import test from "node:test";
import assert from "node:assert/strict";
import {
  simulate,
  PRESETS,
  DEFAULTS,
  LIMITS,
  saltToSodiumMmol,
  normalizeInputs,
} from "../src/model.js";

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ""} expected ${actual} ≈ ${expected} (±${tol})`);

test("salt conversion: 5.3 g NaCl ≈ 90 mmol Na", () => {
  near(saltToSodiumMmol(5.3), 90.7, 0.5);
});

test("Normal preset matches baseline physiology", () => {
  const r = simulate(PRESETS.normal.values);
  near(r.urineVolume, 1.5, 0.25, "urine volume");
  near(r.excretion.urea, 214, 0.01, "urea");
  near(r.excretion.na, 90, 1.5, "Na");
  near(r.excretion.k, 65, 0.01, "K");
  near(r.excretion.creatinine, 12, 0.01, "creatinine");
  assert.ok(r.osmolality >= 500 && r.osmolality <= 650, `osmolality ${r.osmolality}`);
  assert.ok(r.waterReabsorption > 99, `water reabsorption ${r.waterReabsorption}`);
  assert.ok(r.specificGravity > 1.01 && r.specificGravity < 1.025);
  assert.equal(r.filtered.water, 180);
});

test("default inputs equal the Normal preset", () => {
  assert.deepEqual(simulate(DEFAULTS), simulate(PRESETS.normal.values));
  assert.deepEqual(simulate({}), simulate(DEFAULTS));
});

test("Dehydrated preset gives low-volume, concentrated urine", () => {
  const n = simulate(PRESETS.normal.values);
  const d = simulate(PRESETS.dehydrated.values);
  assert.ok(d.urineVolume < 1.0, `volume ${d.urineVolume}`);
  assert.ok(d.urineVolume < n.urineVolume);
  assert.ok(d.osmolality > 900, `osmolality ${d.osmolality}`);
  assert.ok(d.specificGravity > n.specificGravity);
  assert.ok(d.concentrations.urea > n.concentrations.urea);
  assert.ok(d.waterReabsorption > n.waterReabsorption);
});

test("High Protein preset increases urea excretion and osmolar load", () => {
  const n = simulate(PRESETS.normal.values);
  const h = simulate(PRESETS.highProtein.values);
  assert.ok(h.excretion.urea > n.excretion.urea * 2, `urea ${h.excretion.urea}`);
  assert.ok(h.totalOsmoles > n.totalOsmoles + 200, `osmoles ${h.totalOsmoles}`);
  assert.ok(h.urineVolume > n.urineVolume, "osmotic load raises urine volume");
});

test("Low Salt / High Water preset gives dilute, high-volume, low-Na urine", () => {
  const n = simulate(PRESETS.normal.values);
  const l = simulate(PRESETS.lowSaltHighWater.values);
  assert.ok(l.urineVolume > 3, `volume ${l.urineVolume}`);
  assert.ok(l.osmolality < 300, `osmolality ${l.osmolality}`);
  assert.ok(l.excretion.na < 50, `Na ${l.excretion.na}`);
  assert.ok(l.concentrations.na < n.concentrations.na);
  assert.ok(l.specificGravity < n.specificGravity);
});

test("Reduced GFR lowers reabsorption percentages but keeps excretion", () => {
  const n = simulate(PRESETS.normal.values);
  const g = simulate(PRESETS.reducedGfr.values);
  assert.ok(g.waterReabsorption < n.waterReabsorption);
  near(g.excretion.urea, n.excretion.urea, 1e-9);
  assert.ok(g.plasmaCreatinineUmol > n.plasmaCreatinineUmol);
});

test("tubular fluid volume decreases monotonically along the nephron", () => {
  for (const p of Object.values(PRESETS)) {
    const w = simulate(p.values).nodes.map((x) => x.water);
    for (let i = 1; i < w.length; i++) assert.ok(w[i] <= w[i - 1] + 1e-9, `${p.label}: ${w}`);
  }
});

test("segment water reabsorption sums to total reabsorption", () => {
  const r = simulate(PRESETS.normal.values);
  const sum = r.segments.reduce((s, x) => s + x.waterReabsorbed, 0);
  near(sum, r.filtered.water - r.urineVolume, 1e-6);
  near(r.segments[0].waterPctOfFiltered, (200 / 3), 0.01, "PCT reabsorbs ~2/3");
});

test("ADH concentrates urine: higher ADH -> lower volume, higher osmolality", () => {
  let prevV = Infinity;
  let prevO = -Infinity;
  for (const adh of [0, 2, 4, 6, 8, 10]) {
    const r = simulate({ ...DEFAULTS, adh });
    assert.ok(r.urineVolume < prevV, `volume at ADH ${adh}`);
    assert.ok(r.osmolality > prevO, `osmolality at ADH ${adh}`);
    prevV = r.urineVolume;
    prevO = r.osmolality;
  }
});

test("composition shares sum to 100%", () => {
  const r = simulate(PRESETS.highProtein.values);
  near(r.composition.reduce((s, c) => s + c.pct, 0), 100, 1e-9);
});

test("outputs stay finite and physiologically bounded across the input ranges", () => {
  const keys = Object.keys(LIMITS);
  for (let mask = 0; mask < 1 << keys.length; mask++) {
    const inp = {};
    keys.forEach((k, i) => (inp[k] = (mask >> i) & 1 ? LIMITS[k][1] : LIMITS[k][0]));
    const r = simulate(inp);
    for (const v of [r.urineVolume, r.osmolality, r.specificGravity, ...Object.values(r.concentrations)]) {
      assert.ok(Number.isFinite(v));
    }
    assert.ok(r.osmolality >= 40 && r.osmolality <= 1250);
    assert.ok(r.specificGravity >= 1.001 && r.specificGravity <= 1.035);
    assert.ok(r.urineVolume >= 0.2 && r.urineVolume <= 20);
    const w = r.nodes.map((x) => x.water);
    for (let i = 1; i < w.length; i++) assert.ok(w[i] <= w[i - 1] + 1e-9);
  }
});

test("urea is only ever reabsorbed, and plasma urea rises when it has to", () => {
  near(simulate({}).plasmaUrea, 5, 1e-9);
  near(simulate({ gfr: 60 }).plasmaUrea, 15, 1e-9);
  near(simulate({ protein: 150 }).plasmaUrea, 10, 1e-9);
  for (const protein of LIMITS.protein) for (const gfr of LIMITS.gfr) {
    const r = simulate({ protein, gfr });
    const urea = r.nodes.map((n) => n.urea);
    assert.ok(urea.at(-1) < urea[0], `net urea secretion at protein ${protein}, GFR ${gfr}`);
    assert.ok(r.segments.at(-1).ureaReabsorbedPctOfFiltered > 0);
  }
});

test("passing more water than is taken in is not called overhydrated", () => {
  // Hardly drinking, no ADH: litres of pale urine, as in diabetes insipidus.
  const di = simulate({ water: 0.3, adh: 0 });
  assert.ok(di.urineVolume > di.availableWater + 1);
  assert.equal(di.hydration.label, "Losing more water than is taken in");
  assert.equal(di.hydration.level, "high");
  assert.match(simulate({ water: 8, adh: 0 }).hydration.label, /Overhydrated/);
  for (const p of Object.values(PRESETS)) assert.doesNotMatch(simulate(p.values).hydration.label, /Losing/, p.label);
});

test("invalid inputs fall back to defaults and are clamped", () => {
  const n = normalizeInputs({ protein: "abc", water: 99, adh: -5 });
  assert.equal(n.protein, DEFAULTS.protein);
  assert.equal(n.water, LIMITS.water[1]);
  assert.equal(n.adh, 0);
});
