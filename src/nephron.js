// Animated SVG diagram of tubular fluid flow along the nephron.

const NS = "http://www.w3.org/2000/svg";

function el(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// Path pieces, each corresponding to a nephron segment.
const PIECES = [
  { id: "pct", d: "M 150 120 C 175 120, 170 165, 200 165 C 232 165, 226 120, 258 120 C 290 120, 284 165, 316 165 C 330 165, 334 150, 336 140", from: 0, to: 1 },
  { id: "loop", d: "M 336 140 C 345 200, 380 215, 392 270 C 400 320, 404 372, 440 372 C 476 372, 480 320, 488 270 C 496 215, 500 150, 520 140", from: 1, to: 2 },
  { id: "dct", d: "M 520 140 C 528 112, 556 112, 566 140 C 576 168, 604 168, 614 140 C 622 118, 640 116, 652 126", from: 2, to: 3 },
  { id: "cd", d: "M 652 126 C 700 126, 740 130, 790 130 L 790 392", from: 3, to: 5 },
];

const fmtL = (v) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));

function widthFor(volume, gfr) {
  // Tube width scales with the square root of the remaining fraction of filtrate.
  const frac = Math.max(volume / Math.max(gfr, 1), 0.002);
  return 3 + 23 * Math.sqrt(Math.min(frac, 1));
}

export function renderNephron(svg, result) {
  const { nodes, segments, filtered, inputs, adhActivity, color } = result;
  const gfr = filtered.water;
  svg.replaceChildren();

  const defs = el("defs");
  const marker = el("marker", { id: "arrowhead", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" });
  marker.appendChild(el("path", { d: "M 0 0 L 10 5 L 0 10 z", fill: "#3b82c4" }));
  defs.appendChild(marker);
  const grad = el("linearGradient", { id: "medulla", x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.appendChild(el("stop", { offset: "0%", "stop-color": "#f6f1e6", "stop-opacity": 0.2 }));
  grad.appendChild(el("stop", { offset: "100%", "stop-color": "#ecdcb8", "stop-opacity": 0.9 }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Cortex / medulla background
  svg.appendChild(el("rect", { x: 8, y: 60, width: 944, height: 170, rx: 14, fill: "#fbf3f0" }));
  svg.appendChild(el("rect", { x: 8, y: 230, width: 944, height: 228, rx: 14, fill: "url(#medulla)" }));
  svg.appendChild(el("line", { x1: 8, x2: 952, y1: 230, y2: 230, stroke: "#d9c9a6", "stroke-dasharray": "6 6" }));
  svg.appendChild(el("text", { x: 940, y: 80, "text-anchor": "end", class: "seg-sub", "font-weight": 700 }, "CORTEX"));
  svg.appendChild(el("text", { x: 20, y: 446, class: "seg-sub", "font-weight": 700 }, "MEDULLA"));
  svg.appendChild(el("text", { x: 936, y: 448, "text-anchor": "end", class: "seg-sub" }, "Interstitial osmolality rises toward the inner medulla (up to ~1200 mOsm/kg)"));

  // Glomerulus: afferent arteriole, capillary tuft, Bowman's capsule
  svg.appendChild(el("path", { d: "M 20 92 L 62 92", class: "vessel" }));
  svg.appendChild(el("path", { d: "M 20 62 L 58 78", class: "vessel", stroke: "#d9647c" }));
  svg.appendChild(el("text", { x: 18, y: 50, class: "seg-sub" }, "Afferent arteriole"));
  svg.appendChild(el("circle", { cx: 104, cy: 104, r: 46, fill: "#fbe7ea", stroke: "#c2415d", "stroke-width": 3 }));
  svg.appendChild(el("path", {
    d: "M 80 104 C 80 84, 104 80, 106 98 C 108 116, 128 116, 128 98 C 128 84, 112 122, 96 124 C 86 124, 82 114, 80 104",
    fill: "none", stroke: "#c2415d", "stroke-width": 4, "stroke-linecap": "round",
  }));
  svg.appendChild(el("path", { d: "M 150 104 L 150 120", class: "tube-outline", "stroke-width": 8 }));

  // Draw each tubular piece: outline, fluid, animated flow highlight
  const volAt = (i) => nodes[i].water;
  PIECES.forEach((p) => {
    const vIn = volAt(p.from);
    const vOut = volAt(p.to);
    const w = widthFor((vIn + vOut) / 2, gfr);
    svg.appendChild(el("path", { d: p.d, class: "tube-outline", "stroke-width": w + 5 }));
    svg.appendChild(el("path", { d: p.d, class: "tube-fluid", "stroke-width": w, "data-piece": p.id }));
    svg.appendChild(el("path", { d: p.d, class: "tube-flow", "stroke-width": Math.max(1.5, w * 0.22), "data-flow": p.id }));
  });

  // Final urine stream colour reflects urine concentration
  svg.appendChild(el("rect", { x: 781, y: 392, width: 18, height: 40, rx: 6, fill: color.hex, stroke: "#c9b56a", "data-urine-stream": "1" }));

  // Labels
  const label = (x, y, title, sub, anchor = "middle") => {
    svg.appendChild(el("text", { x, y, "text-anchor": anchor, class: "seg-label" }, title));
    if (sub) svg.appendChild(el("text", { x, y: y + 16, "text-anchor": anchor, class: "seg-sub" }, sub));
  };
  label(104, 176, "Glomerulus", "Filtration");
  svg.appendChild(el("text", { x: 104, y: 208, "text-anchor": "middle", class: "flow-label", "data-flow-label": "glomerulus" }, `${fmtL(nodes[0].water)} L/day filtered`));

  label(240, 92, "Proximal convoluted tubule", null);
  label(440, 400, "Loop of Henle", "Counter-current multiplier");
  label(585, 96, "Distal convoluted tubule", null);
  label(800, 104, "Collecting duct", null, "start");

  // Flow volume labels at segment boundaries
  const flowTag = (x, y, value, id, anchor = "middle") => {
    const t = el("text", { x, y, "text-anchor": anchor, class: "flow-label", "data-flow-label": id }, `${fmtL(value)} L/day`);
    svg.appendChild(t);
  };
  flowTag(372, 134, nodes[1].water, "loop-in", "end");
  flowTag(498, 132, nodes[2].water, "dct-in", "start");
  flowTag(716, 150, nodes[3].water, "cd-in");

  // Reabsorption arrows + percentages
  const segById = Object.fromEntries(segments.map((s) => [s.id, s]));
  const reabs = (x1, y1, x2, y2, seg, lx, ly, anchor = "middle") => {
    svg.appendChild(el("path", { d: `M ${x1} ${y1} L ${x2} ${y2}`, class: "reabs-arrow" }));
    const pct = seg.waterPctOfFiltered;
    const txt = pct >= 0
      ? `−${seg.waterReabsorbed.toFixed(1)} L/day (${pct.toFixed(0)}% of filtered)`
      : `net secretion`;
    svg.appendChild(el("text", { x: lx, y: ly, "text-anchor": anchor, class: "reabs-label", "data-reabs": seg.id }, txt));
  };
  reabs(240, 176, 240, 214, segById.pct, 240, 230);
  reabs(440, 356, 440, 318, segById.loop, 404, 334, "end");
  reabs(586, 176, 586, 214, segById.dct, 586, 230);

  // ADH indicator at the collecting duct
  const adh = inputs.adh;
  const boxX = 826, boxY = 190;
  svg.appendChild(el("rect", { x: boxX, y: boxY, width: 118, height: 92, rx: 10, fill: "#ffffff", stroke: "#cfe0e3" }));
  svg.appendChild(el("text", { x: boxX + 59, y: boxY + 20, "text-anchor": "middle", class: "seg-label", "font-size": 13 }, "ADH / vasopressin"));
  svg.appendChild(el("rect", { x: boxX + 12, y: boxY + 32, width: 94, height: 10, rx: 5, fill: "#e3ebed" }));
  svg.appendChild(el("rect", { x: boxX + 12, y: boxY + 32, width: 94 * Math.max(0.02, adh / 10), height: 10, rx: 5, fill: "#2a7fb8", "data-adh-bar": "1" }));
  svg.appendChild(el("text", { x: boxX + 59, y: boxY + 60, "text-anchor": "middle", class: "seg-sub", "data-adh-text": "1" }, `Level ${adh.toFixed(1)} / 10`));
  svg.appendChild(el("text", { x: boxX + 59, y: boxY + 78, "text-anchor": "middle", class: "seg-sub" }, adhActivity > 0.6 ? "AQP2: high" : adhActivity > 0.25 ? "AQP2: moderate" : "AQP2: low"));
  // ADH action arrow toward collecting duct
  svg.appendChild(el("path", { d: `M ${boxX} ${boxY + 46} L 798 ${boxY + 46}`, stroke: "#2a7fb8", "stroke-width": 1.5 + 3 * adhActivity, "stroke-dasharray": "4 3", fill: "none" }));
  const cd = segById.cd;
  svg.appendChild(el("path", { d: "M 770 260 L 722 260", class: "reabs-arrow" }));
  svg.appendChild(el("text", { x: 716, y: 256, "text-anchor": "end", class: "reabs-label", "data-reabs": "cd" }, `−${cd.waterReabsorbed.toFixed(1)} L/day`));
  svg.appendChild(el("text", { x: 716, y: 272, "text-anchor": "end", class: "reabs-label" }, `(${cd.waterPctOfFiltered.toFixed(0)}% of filtered)`));

  // Urine output label
  svg.appendChild(el("text", { x: 770, y: 412, "text-anchor": "end", class: "seg-label" }, "Urine output"));
  svg.appendChild(el("text", { x: 770, y: 430, "text-anchor": "end", class: "flow-label", "data-flow-label": "urine" }, `${fmtL(nodes[5].water)} L/day`));

  const desc = el("desc", {}, `Filtered ${fmtL(nodes[0].water)} L/day; ${fmtL(nodes[1].water)} L/day leaves the proximal tubule; ${fmtL(nodes[3].water)} L/day leaves the loop of Henle; ${fmtL(nodes[4].water)} L/day leaves the distal tubule; urine output ${fmtL(nodes[5].water)} L/day.`);
  svg.appendChild(desc);
}
