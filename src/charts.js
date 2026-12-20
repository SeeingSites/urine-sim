// Lightweight dependency-free SVG charts for UrineSim.

export const SOLUTE_COLORS = {
  urea: "#0f6f7c",
  na: "#e08a1e",
  cl: "#7a9e2f",
  k: "#8b5fbf",
  creatinine: "#c2415d",
  other: "#8a9aa1",
};

const NS = "http://www.w3.org/2000/svg";

function el(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

function niceMax(v) {
  if (v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function fmtTick(v) {
  if (v >= 10) return v.toFixed(0);
  return v.toFixed(1).replace(/\.0$/, "");
}

/**
 * Bar chart of urine solute concentrations (mmol/L).
 * bars: [{ id, label, value }]
 */
export function renderBarChart(container, bars) {
  let svg = container.querySelector("svg");
  const W = 560, H = 330;
  const m = { top: 28, right: 16, bottom: 58, left: 56 };
  const iw = W - m.left - m.right;
  const ih = H - m.top - m.bottom;

  if (!svg) {
    svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Bar chart of urine solute concentrations" });
    container.appendChild(svg);
  }
  svg.replaceChildren();

  const max = niceMax(Math.max(...bars.map((b) => b.value)) * 1.1);
  const ticks = 5;
  for (let i = 0; i <= ticks; i++) {
    const val = (max / ticks) * i;
    const y = m.top + ih - (val / max) * ih;
    svg.appendChild(el("line", { x1: m.left, x2: W - m.right, y1: y, y2: y, stroke: i === 0 ? "#9fb3b9" : "#e3ebed", "stroke-width": 1 }));
    svg.appendChild(el("text", { x: m.left - 8, y: y + 4, "text-anchor": "end", "font-size": 12, fill: "#5b6f77" }, fmtTick(val)));
  }
  svg.appendChild(el("text", {
    transform: `translate(16 ${m.top + ih / 2}) rotate(-90)`,
    "text-anchor": "middle", "font-size": 12, fill: "#5b6f77",
  }, "Concentration (mmol/L)"));

  const slot = iw / bars.length;
  const bw = Math.min(64, slot * 0.62);
  bars.forEach((b, i) => {
    const h = Math.max(0, (b.value / max) * ih);
    const x = m.left + slot * i + (slot - bw) / 2;
    const y = m.top + ih - h;
    const rect = el("rect", {
      class: "bar", x, y, width: bw, height: h, rx: 5,
      fill: SOLUTE_COLORS[b.id] || "#0f6f7c",
    });
    rect.appendChild(el("title", {}, `${b.label}: ${b.value.toFixed(1)} mmol/L`));
    svg.appendChild(rect);
    svg.appendChild(el("text", {
      x: x + bw / 2, y: y - 7, "text-anchor": "middle", "font-size": 13, "font-weight": 700, fill: "#16262c",
      class: "bar-value", "data-solute": b.id,
    }, b.value.toFixed(1)));
    svg.appendChild(el("text", { x: x + bw / 2, y: m.top + ih + 22, "text-anchor": "middle", "font-size": 13, "font-weight": 600, fill: "#16262c" }, b.label));
    svg.appendChild(el("text", { x: x + bw / 2, y: m.top + ih + 40, "text-anchor": "middle", "font-size": 11, fill: "#5b6f77" }, "mmol/L"));
  });
}

function arcPath(cx, cy, rOuter, rInner, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(rOuter, a0);
  const [x1, y1] = p(rOuter, a1);
  const [x2, y2] = p(rInner, a1);
  const [x3, y3] = p(rInner, a0);
  return `M ${x0} ${y0} A ${rOuter} ${rOuter} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${rInner} ${rInner} 0 ${large} 0 ${x3} ${y3} Z`;
}

/**
 * Donut chart of 24 h solute composition.
 * composition: [{ id, label, mmol, pct }]
 */
export function renderDonutChart(container, composition) {
  let svg = container.querySelector("svg");
  let legend = container.querySelector(".legend");
  const S = 300, cx = S / 2, cy = S / 2, rO = 130, rI = 82;
  if (!svg) {
    svg = el("svg", { viewBox: `0 0 ${S} ${S}`, role: "img", "aria-label": "Donut chart of 24-hour urine solute composition" });
    container.appendChild(svg);
    legend = document.createElement("ul");
    legend.className = "legend";
    container.appendChild(legend);
  }
  svg.replaceChildren();
  legend.replaceChildren();

  const total = composition.reduce((s, c) => s + c.mmol, 0);
  const centerTitle = el("text", { x: cx, y: cy - 8, "text-anchor": "middle", "font-size": 15, "font-weight": 700, fill: "#16262c" }, "Total osmoles");
  const centerValue = el("text", { x: cx, y: cy + 16, "text-anchor": "middle", "font-size": 20, "font-weight": 800, fill: "#0a525c" }, Math.round(total).toString());
  const centerUnit = el("text", { x: cx, y: cy + 36, "text-anchor": "middle", "font-size": 12, fill: "#5b6f77" }, "mOsm / 24 h");

  const slices = [];
  const items = [];
  const setActive = (id) => {
    slices.forEach((s) => s.classList.toggle("dim", id !== null && s.dataset.id !== id));
    items.forEach((li) => li.classList.toggle("active", id !== null && li.dataset.id === id));
    const c = composition.find((x) => x.id === id);
    if (c) {
      centerTitle.textContent = c.label;
      centerValue.textContent = `${c.pct.toFixed(1)}%`;
      centerUnit.textContent = `${c.mmol.toFixed(1)} / 24 h`;
    } else {
      centerTitle.textContent = "Total osmoles";
      centerValue.textContent = Math.round(total).toString();
      centerUnit.textContent = "mOsm / 24 h";
    }
  };

  let angle = -Math.PI / 2;
  composition.forEach((c) => {
    const sweep = total > 0 ? (c.mmol / total) * Math.PI * 2 : 0;
    const a0 = angle;
    const a1 = angle + Math.max(sweep - 0.012, 0.001);
    angle += sweep;
    const path = el("path", {
      d: arcPath(cx, cy, rO, rI, a0, a1),
      fill: SOLUTE_COLORS[c.id] || "#999",
      class: "donut-slice",
      "data-id": c.id,
      tabindex: 0,
    });
    path.appendChild(el("title", {}, `${c.label}: ${c.mmol.toFixed(1)} per 24 h (${c.pct.toFixed(1)}%)`));
    path.addEventListener("mouseenter", () => setActive(c.id));
    path.addEventListener("mouseleave", () => setActive(null));
    path.addEventListener("focus", () => setActive(c.id));
    path.addEventListener("blur", () => setActive(null));
    svg.appendChild(path);
    slices.push(path);

    if (c.pct >= 6) {
      const mid = (a0 + a1) / 2;
      const rr = (rO + rI) / 2;
      svg.appendChild(el("text", {
        x: cx + rr * Math.cos(mid), y: cy + rr * Math.sin(mid) + 4,
        "text-anchor": "middle", "font-size": 12, "font-weight": 700, fill: "#fff", "pointer-events": "none",
      }, `${Math.round(c.pct)}%`));
    }

    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "legend-item";
    btn.dataset.id = c.id;
    const sw = document.createElement("span");
    sw.className = "legend-swatch";
    sw.style.background = SOLUTE_COLORS[c.id] || "#999";
    const name = document.createElement("span");
    name.textContent = c.label;
    const amt = document.createElement("span");
    amt.className = "amt";
    amt.textContent = `${c.mmol.toFixed(1)} / 24 h`;
    name.appendChild(amt);
    const pct = document.createElement("span");
    pct.className = "pct";
    pct.textContent = `${c.pct.toFixed(1)}%`;
    btn.append(sw, name, pct);
    btn.addEventListener("mouseenter", () => setActive(c.id));
    btn.addEventListener("mouseleave", () => setActive(null));
    btn.addEventListener("focus", () => setActive(c.id));
    btn.addEventListener("blur", () => setActive(null));
    li.appendChild(btn);
    legend.appendChild(li);
    items.push(btn);
  });

  svg.append(centerTitle, centerValue, centerUnit);
}
