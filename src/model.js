// UrineSim physiological model.
// Educational mass-balance model of glomerular filtration, tubular
// reabsorption/secretion and urine formation in a healthy adult.
// All flows are per day (24 h). Nothing here is medical advice.

export const NACL_MOLAR_MASS = 58.44; // g/mol

export const PLASMA = {
  na: 140, // mmol/L
  k: 4.2, // mmol/L
  cl: 103, // mmol/L
  urea: 5.0, // mmol/L at the default diet and GFR; simulate() derives the actual level
  otherOsmoles: 14, // mOsm/L (glucose, HCO3-, Ca2+, Mg2+, phosphate, etc.)
  osmolality: 290, // mOsm/kg
};

// Typical contributions to 24 h urine osmoles not tracked individually
// (NH4+, phosphate, sulfate, organic acids, urate, Ca2+, Mg2+, ...).
export const OTHER_OSMOLES_BASE = 390; // mOsm/day at 75 g protein

export const LIMITS = {
  protein: [10, 250],
  salt: [0.5, 20],
  water: [0.3, 8],
  adh: [0, 10],
  gfr: [30, 220],
  potassium: [20, 150],
  creatinine: [4, 25],
};

export const DEFAULTS = {
  protein: 75, // g/day
  salt: 5.3, // g NaCl/day
  water: 2.2, // L/day
  adh: 4, // relative 0-10
  gfr: 180, // L/day
  potassium: 65, // mmol/day
  creatinine: 12, // mmol/24h
};

export const PRESETS = {
  normal: {
    label: "Normal",
    description: "Typical adult diet and hydration.",
    values: { ...DEFAULTS },
  },
  dehydrated: {
    label: "Dehydrated",
    description: "Low fluid intake; ADH rises and the kidney conserves water.",
    values: { ...DEFAULTS, water: 0.8, adh: 9.5 },
  },
  highProtein: {
    label: "High Protein",
    description: "High protein intake raises urea production and the osmolar load.",
    values: { ...DEFAULTS, protein: 180, water: 2.5 },
  },
  lowSaltHighWater: {
    label: "Low Salt / High Water",
    description: "Large fluid intake with low ADH produces dilute, high-volume urine.",
    values: { ...DEFAULTS, salt: 2.0, water: 5.0, adh: 0.5 },
  },
  reducedGfr: {
    label: "Reduced GFR",
    description: "Lower filtration rate (e.g. 60 L/day); the tubules compensate.",
    values: { ...DEFAULTS, gfr: 60 },
  },
};

export function saltToSodiumMmol(saltG) {
  return (saltG / NACL_MOLAR_MASS) * 1000;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeInputs(raw = {}) {
  const out = {};
  for (const key of Object.keys(DEFAULTS)) {
    const [lo, hi] = LIMITS[key];
    out[key] = clamp(num(raw[key], DEFAULTS[key]), lo, hi);
  }
  return out;
}

// ADH-dependent urine osmolality bounds (mOsm/kg).
export function osmolalityBounds(adh) {
  const a = clamp(adh, 0, 10) / 10;
  const maxOsm = 110 + 1090 * Math.pow(a, 0.8); // ADH 0 -> ~110 (dilute), ADH 10 -> 1200
  const minOsm = Math.min(50 + 600 * Math.pow(a, 1.5), maxOsm - 20);
  return { minOsm, maxOsm };
}

const smoothstep = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

export function urineColor(osm) {
  const stops = [
    { osm: 50, hex: "#fbf8e3", name: "Almost colorless" },
    { osm: 150, hex: "#f8f1c4", name: "Very pale straw" },
    { osm: 300, hex: "#f2e39a", name: "Pale straw" },
    { osm: 500, hex: "#ecd468", name: "Straw" },
    { osm: 650, hex: "#e3c247", name: "Yellow" },
    { osm: 800, hex: "#d3a52c", name: "Dark yellow" },
    { osm: 1000, hex: "#bb871d", name: "Amber" },
    { osm: 1200, hex: "#9c6a12", name: "Deep amber" },
  ];
  let i = 0;
  while (i < stops.length - 2 && osm > stops[i + 1].osm) i++;
  const a = stops[i];
  const b = stops[i + 1];
  const t = clamp((osm - a.osm) / (b.osm - a.osm), 0, 1);
  const mix = (x, y) => Math.round(x + (y - x) * t);
  const pa = [1, 3, 5].map((k) => parseInt(a.hex.slice(k, k + 2), 16));
  const pb = [1, 3, 5].map((k) => parseInt(b.hex.slice(k, k + 2), 16));
  const hex = "#" + pa.map((v, k) => mix(v, pb[k]).toString(16).padStart(2, "0")).join("");
  const name = (t < 0.5 ? a : b).name;
  return { hex, name };
}

export function hydrationStatus(osm, volume, availableWater = Infinity) {
  // More urine than there is water to spare: the body is drying out, however pale the urine.
  if (volume > availableWater + 0.25) return { label: "Losing more water than is taken in", level: "high" };
  if (volume > 3.0 && osm < 200) return { label: "Overhydrated / water loaded", level: "low" };
  if (osm < 300) return { label: "Well hydrated (dilute urine)", level: "low" };
  if (osm <= 700) return { label: "Typical hydration", level: "normal" };
  if (osm <= 900) return { label: "Mildly concentrated", level: "mid" };
  return { label: "Dehydrated (highly concentrated urine)", level: "high" };
}

/**
 * Simulate one day of renal function.
 * @param {object} raw inputs (see DEFAULTS)
 */
export function simulate(raw = {}) {
  const inp = normalizeInputs(raw);
  const { protein, salt, water, adh, gfr, potassium, creatinine } = inp;

  // ---- Intake-driven steady-state excretion -------------------------------
  const sodiumIntake = saltToSodiumMmol(salt); // mmol/day
  const ureaExcretion = 214 * (protein / 75); // mmol/24h
  const naExcretion = 90 * (sodiumIntake / saltToSodiumMmol(5.3)); // mmol/24h
  const kExcretion = potassium; // mmol/24h
  const creatExcretion = creatinine; // mmol/24h
  const clExcretion = naExcretion + 0.5 * kExcretion; // rough electroneutrality partner
  const otherOsmoles = OTHER_OSMOLES_BASE * (0.6 + 0.4 * (protein / 75));

  // Na, K (and their accompanying anions) plus other osmoles; urea counted separately.
  const nonUreaOsmoles = naExcretion + clExcretion + kExcretion + creatExcretion + otherOsmoles;
  const totalOsmoles = ureaExcretion + nonUreaOsmoles; // mOsm/day

  // ---- Water balance ------------------------------------------------------
  // Drinks + water in food + metabolic water - insensible (skin/lung) - fecal loss.
  const availableWater = water + 1.0 + 0.3 - 0.9 - 0.1; // L/day
  const { minOsm, maxOsm } = osmolalityBounds(adh);

  // ADH sets the "preferred" urine osmolality; urea permeates the inner
  // medullary collecting duct, so it adds less than fully impermeant osmoles
  // to the concentrating requirement.
  const targetOsm = minOsm + (maxOsm - minOsm) * 0.88;
  const effectiveOsmoles = nonUreaOsmoles + 0.6 * ureaExcretion;
  let volume = effectiveOsmoles / targetOsm;
  volume = 0.85 * volume + 0.15 * availableWater;

  // Feasible range: cannot concentrate beyond maxOsm, cannot dilute below
  // minOsm, cannot excrete more water than is available, and a practical
  // upper limit of ~20 L/day (the water-excreting capacity of the kidney).
  const vConcentrating = totalOsmoles / maxOsm;
  const vDiluting = totalOsmoles / minOsm;
  // (With too little ADH even a dry body must pass vConcentrating, as in diabetes insipidus.)
  const vAvailable = Math.max(availableWater, vConcentrating);
  const vUpper = Math.min(vDiluting, vAvailable, 20, 0.9 * gfr * 0.12);
  const vLower = Math.min(vConcentrating, vUpper);
  volume = clamp(volume, vLower, Math.max(vUpper, vLower));
  volume = Math.max(volume, 0.2);

  const osmolality = clamp(totalOsmoles / volume, 40, 1250);
  const specificGravity = clamp(1 + 0.00003 * osmolality, 1.001, 1.035);

  const conc = {
    urea: ureaExcretion / volume,
    na: naExcretion / volume,
    k: kExcretion / volume,
    cl: clExcretion / volume,
    creatinine: creatExcretion / volume,
  };

  // ---- Filtered loads -----------------------------------------------------
  const plasmaCreat = creatExcretion / (gfr * 1.1); // ~10% of excreted creatinine is secreted
  // The tubules only reabsorb urea, so when more is made or less is filtered, plasma urea
  // rises until the kidneys excrete what the liver produces.
  const plasmaUrea = PLASMA.urea * (ureaExcretion / 214) * (DEFAULTS.gfr / gfr);
  const filtered = {
    water: gfr,
    na: gfr * PLASMA.na,
    k: gfr * PLASMA.k,
    cl: gfr * PLASMA.cl,
    urea: gfr * plasmaUrea,
    creatinine: gfr * plasmaCreat,
    osmoles: gfr * PLASMA.osmolality,
  };

  const excreted = {
    water: volume,
    na: naExcretion,
    k: kExcretion,
    cl: clExcretion,
    urea: ureaExcretion,
    creatinine: creatExcretion,
    osmoles: totalOsmoles,
  };

  // ---- Segmental handling -------------------------------------------------
  // Remaining fraction of the filtered load leaving each segment.
  const naExit = { pct: 0.35, loop: 0.1, dct: 0.05 };
  const clExit = { pct: 0.36, loop: 0.12, dct: 0.06 };
  const ureaExit = { pct: 0.5, loop: 0.6, dct: 0.55 };
  const kExit = { pct: 0.33, loop: 0.2, dct: 0.12 };
  const waterExit = { pct: 1 / 3, loop: 0.2, dct: 0.12 };
  const creatExit = { pct: 1.0, loop: 1.0, dct: 1.0 };

  const a = adh / 10;
  const dctWaterOut = gfr * waterExit.dct;
  // ADH inserts aquaporin-2 in the collecting duct: high ADH -> small final volume.
  const urineFracOfDct = clamp(volume / dctWaterOut, 0.005, 0.98);
  const waterCD = dctWaterOut * (urineFracOfDct + (1 - urineFracOfDct) * (0.25 + 0.1 * (1 - a)));

  const seg = (name, key, water, na, cl, k, urea, creat) => ({
    id: key,
    name,
    water,
    na,
    cl,
    k,
    urea,
    creatinine: creat,
  });

  const nodes = [
    seg("Bowman's capsule (filtered)", "glomerulus", filtered.water, filtered.na, filtered.cl, filtered.k, filtered.urea, filtered.creatinine),
    seg("End of proximal tubule", "pct", gfr * waterExit.pct, filtered.na * naExit.pct, filtered.cl * clExit.pct, filtered.k * kExit.pct, filtered.urea * ureaExit.pct, filtered.creatinine * creatExit.pct),
    seg("End of loop of Henle", "loop", gfr * waterExit.loop, filtered.na * naExit.loop, filtered.cl * clExit.loop, filtered.k * kExit.loop, filtered.urea * ureaExit.loop, filtered.creatinine),
    seg("End of distal tubule", "dct", dctWaterOut, filtered.na * naExit.dct, filtered.cl * clExit.dct, filtered.k * kExit.dct, filtered.urea * ureaExit.dct, filtered.creatinine),
    seg("Collecting duct (mid)", "cd", waterCD, (filtered.na * naExit.dct + naExcretion) / 2, (filtered.cl * clExit.dct + clExcretion) / 2, (filtered.k * kExit.dct + kExcretion) / 2, (filtered.urea * ureaExit.dct + ureaExcretion) / 2, (filtered.creatinine + creatExcretion) / 2),
    seg("Urine output", "urine", volume, naExcretion, clExcretion, kExcretion, ureaExcretion, creatExcretion),
  ];

  // Segment summaries: what each segment reabsorbs (negative = net secretion).
  const segmentDefs = [
    { id: "pct", name: "Proximal convoluted tubule", from: 0, to: 1 },
    { id: "loop", name: "Loop of Henle", from: 1, to: 2 },
    { id: "dct", name: "Distal convoluted tubule", from: 2, to: 3 },
    { id: "cd", name: "Collecting duct", from: 3, to: 5 },
  ];
  const segments = segmentDefs.map((d) => {
    const f = nodes[d.from];
    const t = nodes[d.to];
    const waterReabs = f.water - t.water;
    return {
      id: d.id,
      name: d.name,
      inflow: f.water,
      outflow: t.water,
      waterReabsorbed: waterReabs,
      waterPctOfFiltered: (waterReabs / filtered.water) * 100,
      waterPctOfInflow: f.water > 0 ? (waterReabs / f.water) * 100 : 0,
      naReabsorbedPctOfFiltered: ((f.na - t.na) / filtered.na) * 100,
      ureaReabsorbedPctOfFiltered: ((f.urea - t.urea) / filtered.urea) * 100,
    };
  });

  const waterReabsorption = ((gfr - volume) / gfr) * 100;
  const soluteReabsorption = ((filtered.osmoles - totalOsmoles) / filtered.osmoles) * 100;
  const naReabsorption = ((filtered.na - naExcretion) / filtered.na) * 100;

  const composition = [
    { id: "urea", label: "Urea", mmol: ureaExcretion },
    { id: "na", label: "Na⁺", mmol: naExcretion },
    { id: "cl", label: "Cl⁻", mmol: clExcretion },
    { id: "k", label: "K⁺", mmol: kExcretion },
    { id: "creatinine", label: "Creatinine", mmol: creatExcretion },
    { id: "other", label: "Other osmoles", mmol: otherOsmoles },
  ];
  const compTotal = composition.reduce((s, c) => s + c.mmol, 0);
  composition.forEach((c) => (c.pct = (c.mmol / compTotal) * 100));

  const color = urineColor(osmolality);
  const hydration = hydrationStatus(osmolality, volume, availableWater);

  // Share of ADH effect, for the diagram indicator.
  const adhActivity = smoothstep(adh / 10) * 0.3 + (adh / 10) * 0.7;

  return {
    inputs: inp,
    sodiumIntake,
    urineVolume: volume,
    availableWater,
    concentrations: conc,
    excretion: {
      urea: ureaExcretion,
      na: naExcretion,
      k: kExcretion,
      cl: clExcretion,
      creatinine: creatExcretion,
      other: otherOsmoles,
    },
    osmolality,
    osmolalityBounds: { minOsm, maxOsm },
    specificGravity,
    totalOsmoles,
    waterReabsorption,
    soluteReabsorption,
    naReabsorption,
    filtered,
    excreted,
    nodes,
    segments,
    composition,
    color,
    hydration,
    adhActivity,
    plasmaCreatinineUmol: plasmaCreat * 1000,
    plasmaUrea,
  };
}
