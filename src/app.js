import { simulate, PRESETS, DEFAULTS, LIMITS, saltToSodiumMmol } from "./model.js";
import { renderBarChart, renderDonutChart } from "./charts.js";
import { renderNephron } from "./nephron.js";

const CONTROLS = [
  { key: "protein", label: "Protein intake", unit: "g/day", step: 1, group: "primary", digits: 0,
    sub: () => `Drives urea production` },
  { key: "salt", label: "Salt (NaCl) intake", unit: "g/day", step: 0.1, group: "primary", digits: 1,
    sub: (v) => `≈ ${saltToSodiumMmol(v.salt).toFixed(0)} mmol Na⁺/day` },
  { key: "water", label: "Water / fluid intake", unit: "L/day", step: 0.1, group: "primary", digits: 1,
    sub: () => `Drinks; food & metabolic water added by the model` },
  { key: "adh", label: "ADH (vasopressin) level", unit: "/ 10", step: 0.5, group: "primary", digits: 1,
    sub: (v) => (v.adh >= 7 ? "High: collecting duct reabsorbs water" : v.adh <= 2 ? "Low: water diuresis, dilute urine" : "Moderate") },
  { key: "gfr", label: "GFR", unit: "L/day", step: 1, group: "secondary", digits: 0,
    sub: (v) => `≈ ${((v.gfr * 1000) / 1440).toFixed(0)} mL/min` },
  { key: "potassium", label: "Potassium intake", unit: "mmol/day", step: 1, group: "secondary", digits: 0,
    sub: () => `Sets steady-state K⁺ excretion` },
  { key: "creatinine", label: "Muscle mass / creatinine production", unit: "mmol/24 h", step: 0.5, group: "secondary", digits: 1,
    sub: () => `Creatinine is freely filtered and not reabsorbed` },
];

const state = { ...DEFAULTS };
let activePreset = "normal";

const $ = (sel) => document.querySelector(sel);

function buildControls() {
  for (const c of CONTROLS) {
    const [min, max] = LIMITS[c.key];
    const wrap = document.createElement("div");
    wrap.className = "control";
    wrap.innerHTML = `
      <div class="control-head">
        <label for="in-${c.key}">${c.label}</label>
        <output id="out-${c.key}" for="in-${c.key}"></output>
      </div>
      <input type="range" id="in-${c.key}" min="${min}" max="${max}" step="${c.step}" value="${state[c.key]}" />
      <div class="range-ends"><span>${min}</span><span>${max} ${c.unit === "/ 10" ? "" : c.unit}</span></div>
      <span class="sub" id="sub-${c.key}"></span>`;
    $(c.group === "primary" ? "#primary-inputs" : "#secondary-inputs").appendChild(wrap);
    wrap.querySelector("input").addEventListener("input", (e) => {
      state[c.key] = Number(e.target.value);
      activePreset = matchPreset();
      update();
    });
  }
}

function buildPresets() {
  const box = $("#preset-buttons");
  for (const [id, p] of Object.entries(PRESETS)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset-btn";
    b.dataset.preset = id;
    b.textContent = p.label;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => applyPreset(id));
    box.appendChild(b);
  }
}

function matchPreset() {
  for (const [id, p] of Object.entries(PRESETS)) {
    if (Object.keys(DEFAULTS).every((k) => Math.abs(p.values[k] - state[k]) < 1e-9)) return id;
  }
  return null;
}

function applyPreset(id) {
  Object.assign(state, PRESETS[id].values);
  activePreset = id;
  update();
}

function fmt(v, d) {
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

function renderStats(r) {
  const c = r.concentrations;
  const stats = [
    { label: "Urine volume", value: fmt(r.urineVolume, 2), unit: "L/day", note: `Typical 1–2 L/day`, cls: "" },
    { label: "Urine osmolality", value: fmt(r.osmolality, 0), unit: "mOsm/kg", note: `Range now ${r.osmolalityBounds.minOsm.toFixed(0)}–${r.osmolalityBounds.maxOsm.toFixed(0)} at this ADH`, cls: "amber" },
    { label: "Specific gravity", value: r.specificGravity.toFixed(3), unit: "", note: "Approx. 1.001–1.035", cls: "amber" },
    { label: "Water reabsorbed", value: fmt(r.waterReabsorption, 2), unit: "%", note: `${fmt(r.filtered.water - r.urineVolume, 1)} of ${fmt(r.filtered.water, 0)} L/day`, cls: "" },
    { label: "Solute reabsorbed", value: fmt(r.soluteReabsorption, 1), unit: "%", note: `${fmt(r.totalOsmoles, 0)} of ${fmt(r.filtered.osmoles, 0)} mOsm/day excreted`, cls: "" },
    { label: "Na⁺ reabsorbed", value: fmt(r.naReabsorption, 2), unit: "%", note: `${fmt(r.excretion.na, 0)} mmol/24 h excreted`, cls: "" },
    { label: "Urea", value: fmt(c.urea, 1), unit: "mM", note: `${fmt(r.excretion.urea, 0)} mmol/24 h`, cls: "accent" },
    { label: "Na⁺ / K⁺", value: `${fmt(c.na, 0)} / ${fmt(c.k, 0)}`, unit: "mM", note: `${fmt(r.excretion.na, 0)} / ${fmt(r.excretion.k, 0)} mmol/24 h`, cls: "accent" },
    { label: "Creatinine", value: fmt(c.creatinine, 1), unit: "mM", note: `${fmt(r.excretion.creatinine, 1)} mmol/24 h`, cls: "accent" },
    { label: "Hydration status", value: r.color.name, unit: "", note: r.hydration.label, cls: "amber", small: true },
  ];
  const grid = $("#stat-grid");
  grid.replaceChildren();
  for (const s of stats) {
    const d = document.createElement("div");
    d.className = `stat ${s.cls}`;
    d.dataset.stat = s.label;
    d.innerHTML = `<div class="label"></div><div class="value"></div><div class="note"></div>`;
    d.querySelector(".label").textContent = s.label;
    const val = d.querySelector(".value");
    val.textContent = s.value;
    if (s.small) val.style.fontSize = "1.2rem";
    if (s.unit) {
      const sm = document.createElement("small");
      sm.textContent = s.unit;
      val.appendChild(sm);
    }
    d.querySelector(".note").textContent = s.note;
    grid.appendChild(d);
  }
}

function renderSegmentTable(r) {
  const tb = $("#seg-table tbody");
  tb.replaceChildren();
  const rows = [
    { name: "Glomerulus (filtration)", inflow: null, outflow: r.nodes[0].water, water: null, pct: null, na: null },
    ...r.segments.map((s) => ({ name: s.name, inflow: s.inflow, outflow: s.outflow, water: s.waterReabsorbed, pct: s.waterPctOfFiltered, na: s.naReabsorbedPctOfFiltered })),
  ];
  for (const row of rows) {
    const tr = document.createElement("tr");
    const cells = [
      row.name,
      row.inflow === null ? "—" : fmt(row.inflow, 1),
      fmt(row.outflow, row.outflow < 10 ? 2 : 1),
      row.water === null ? "—" : fmt(row.water, 1),
      row.pct === null ? "—" : `${fmt(row.pct, 1)}%`,
      row.na === null ? "—" : `${fmt(row.na, 1)}%`,
    ];
    cells.forEach((c, i) => {
      const td = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) td.scope = "row";
      td.textContent = c;
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
}

function renderBalanceTable(r) {
  const tb = $("#balance-table tbody");
  tb.replaceChildren();
  const f = r.filtered;
  const e = r.excretion;
  const rows = [
    ["Water", `${fmt(f.water, 1)} L`, `${fmt(r.urineVolume, 2)} L`, r.waterReabsorption, null],
    ["Na⁺", `${fmt(f.na, 0)} mmol`, `${fmt(e.na, 1)} mmol`, ((f.na - e.na) / f.na) * 100, r.concentrations.na],
    ["Cl⁻", `${fmt(f.cl, 0)} mmol`, `${fmt(e.cl, 1)} mmol`, ((f.cl - e.cl) / f.cl) * 100, r.concentrations.cl],
    ["K⁺", `${fmt(f.k, 0)} mmol`, `${fmt(e.k, 1)} mmol`, ((f.k - e.k) / f.k) * 100, r.concentrations.k],
    ["Urea", `${fmt(f.urea, 0)} mmol`, `${fmt(e.urea, 1)} mmol`, ((f.urea - e.urea) / f.urea) * 100, r.concentrations.urea],
    ["Creatinine", `${fmt(f.creatinine, 1)} mmol`, `${fmt(e.creatinine, 1)} mmol`, ((f.creatinine - e.creatinine) / f.creatinine) * 100, r.concentrations.creatinine],
  ];
  for (const [name, filt, exc, re, conc] of rows) {
    const tr = document.createElement("tr");
    const reText = re >= 0 ? `${fmt(re, 1)}%` : `net secretion (${fmt(-re, 1)}%)`;
    [name, filt, exc, reText, conc === null ? "—" : `${fmt(conc, 1)} mmol/L`].forEach((c, i) => {
      const td = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) td.scope = "row";
      td.textContent = c;
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
}

function update() {
  const r = simulate(state);

  for (const c of CONTROLS) {
    const input = $(`#in-${c.key}`);
    if (Number(input.value) !== state[c.key]) input.value = state[c.key];
    $(`#out-${c.key}`).textContent = `${fmt(state[c.key], c.digits)} ${c.unit}`;
    $(`#sub-${c.key}`).textContent = c.sub(state);
  }

  document.querySelectorAll(".preset-btn").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.preset === activePreset));
  });
  $("#preset-desc").textContent = activePreset
    ? PRESETS[activePreset].description
    : "Custom settings — adjust any slider to explore.";

  renderStats(r);
  renderNephron($("#nephron-svg"), r);
  $("#urine-swatch").style.background = r.color.hex;
  $("#urine-color-name").textContent = r.color.name;
  $("#urine-hydration").textContent = r.hydration.label;
  renderSegmentTable(r);
  renderBalanceTable(r);

  const c = r.concentrations;
  renderBarChart($("#bar-chart"), [
    { id: "urea", label: "Urea", value: c.urea },
    { id: "na", label: "Na⁺", value: c.na },
    { id: "cl", label: "Cl⁻", value: c.cl },
    { id: "k", label: "K⁺", value: c.k },
    { id: "creatinine", label: "Creatinine", value: c.creatinine },
  ]);
  renderDonutChart($("#donut-chart"), r.composition);

  window.__urineSim = { state: { ...state }, result: r, preset: activePreset };
}

buildControls();
buildPresets();
$("#reset-btn").addEventListener("click", () => applyPreset("normal"));
update();
