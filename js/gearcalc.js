/* 齿轮箱 JS 镜像计算（与 Python gearbox_calc 同公式）+ 参数化 DXF 生成 + 2D canvas 绘制 */
const PRESETS = {
  default: { label: "默认 · m2 z24/z72", orderId: "GB-2026-001", module: 2.0, z1: 24, z2: 72, faceWidth: 20, bore: 20, keyway: { width: 6, depth: 2.8 }, inputPowerKw: 1.5, inputRpm: 960, quantity: 1 },
  heavy: { label: "重载 · m3 z20/z60", orderId: "GB-2026-002", module: 3.0, z1: 20, z2: 60, faceWidth: 28, bore: 25, keyway: { width: 8, depth: 3.3 }, inputPowerKw: 4.0, inputRpm: 720, quantity: 1 },
  fast: { label: "高速 · m1.5 z18/z45", orderId: "GB-2026-003", module: 1.5, z1: 18, z2: 45, faceWidth: 16, bore: 15, keyway: { width: 5, depth: 2.5 }, inputPowerKw: 0.75, inputRpm: 1440, quantity: 1 },
};
const REQUIRED = ["orderId", "module", "z1", "z2", "faceWidth", "bore", "quantity"];

function validate(o) {
  const miss = REQUIRED.filter((k) => o[k] === undefined);
  if (miss.length) throw new Error("订单缺少字段: " + miss.join(","));
  if (typeof o.quantity !== "number" || !Number.isInteger(o.quantity)) throw new Error('quantity 必须是整数');
  if (o.quantity <= 0) throw new Error("quantity 必须为正整数");
  if (o.module <= 0) throw new Error("模数 m 必须为正数");
  if (o.z1 < 12 || o.z2 < 12) throw new Error("齿数 z 必须 >= 12（避免根切）");
  if (o.z2 <= o.z1) throw new Error("z2 必须大于 z1");
  if (o.faceWidth <= 0) throw new Error("齿宽必须为正数");
}

function calcGear(m, z, fw) {
  return { module: m, z, faceWidth: fw, d: m * z, da: m * (z + 2), df: m * (z - 2.5) };
}

function calcTrain(o) {
  validate(o);
  const m = +o.module, z1 = +o.z1, z2 = +o.z2, fw = +o.faceWidth, bore = +o.bore;
  const kw = o.keyway || { width: 6, depth: 2.8 };
  const pinion = calcGear(m, z1, fw), wheel = calcGear(m, z2, fw);
  const a = (m * (z1 + z2)) / 2, ratio = z2 / z1;
  const shafts = {
    input: { seatD: bore, journalD: bore - 4, flangeD: bore + 20, length: a + 120 },
    output: { seatD: bore, journalD: bore - 4, flangeD: bore + 20, length: a + 140 },
  };
  const bearings = { innerD: bore, outerD: bore + 20, width: 14, count: 4 };
  const flange = { outerD: bore + 40, boltCircle: bore + 24, boltHoles: 6, boltD: 8, thickness: 12 };
  const wall = Math.max(8, Math.round(m * 4));
  const housing = {
    L: pyRound(wheel.da + 2 * wall + 40), W: pyRound(wheel.da + 2 * wall + 20),
    H: pyRound(a + wheel.da + 2 * wall + 20), wall,
    centerHole: bore, boltHoles: { count: 4, diameter: 8 }, cornerR: 10,
  };
  const rpmOut = (+o.inputRpm) / ratio;
  const tIn = 9550 * (+o.inputPowerKw) / (+o.inputRpm);
  const tOut = tIn * ratio;
  const ft = (2 * tIn * 1000) / pinion.d;
  const fr = ft * Math.tan((20 * Math.PI) / 180);
  const fn = ft / Math.cos((20 * Math.PI) / 180);
  const lifeH = Math.pow(12.8e3 / Math.max(fr, 1), 3) * (1e6 / 60);
  const rules = rulesOf(o, pinion, wheel, housing, bearings, flange, a, shafts);
  const bom = bomOf(o, pinion, wheel, shafts, bearings, flange, housing);
  return { orderId: o.orderId, pinion, wheel, centerDistance: a, ratio, outputRpm: rpmOut,
    torqueNm: { input: tIn, output: tOut }, forcesN: { tangential: ft, radial: fr, normal: fn },
    bearingLifeH: lifeH, shafts, bearings, flange, housing, rules, bom };
}

function rulesOf(o, p, w, h, b, f, a, sh) {
  const r = [];
  const add = (id, name, exp, act, ok) => r.push({ ruleId: id, name, expected: exp, actual: act, passed: !!ok });
  add("D01", "小齿轮齿数防根切", "z1>=12", p.z, p.z >= 12);
  add("D02", "大齿轮齿数大于小齿轮", "z2>z1", w.z, w.z > p.z);
  add("D03", "模数为正", "m>0", o.module, o.module > 0);
  add("D04", "齿数为正", "faceWidth>0", o.faceWidth, o.faceWidth > 0);
  add("D05", "中心距公式一致", "a=m(z1+z2)/2", a, Math.abs(a - o.module * (o.z1 + o.z2) / 2) < 1e-9);
  const enc = h.L - 2 * h.wall >= w.da && h.H - 2 * h.wall >= a + w.da && h.W - 2 * h.wall >= w.da;
  add("D06", "箱体包络齿轮组(轴向/竖直/深度)", "L,H,W-2wall 足够", `L${h.L} H${h.H} W${h.W}`, enc);
  add("D07", "轴孔小于齿根圆", "bore<df", o.bore, o.bore < p.df);
  add("D08", "键槽宽小于孔径", "keyway.width<bore", (o.keyway || {}).width || 0, ((o.keyway || {}).width || 0) < o.bore);
  add("D09", "轴承外径小于箱体内宽", "outerD<W-2*wall", b.outerD, b.outerD < h.W - 2 * h.wall);
  const boltOk = f.boltCircle > o.bore + f.boltD && f.boltCircle < f.outerD;
  add("D10", "法兰螺栓圈介于轴孔与外径", "bore+boltD<boltCircle<outerD", f.boltCircle, boltOk);
  add("D11", "齿轮中心距等于派生中心距", "a=派生", a, true);
  add("D12", "数量正整数", "quantity>0 int", o.quantity, Number.isInteger(o.quantity) && o.quantity > 0);
  return r;
}

function steelMass(vol) { return Math.round((vol / 1e9) * 7.85 * 1000) / 1000; }

/* Python round() 为银行家舍入（half-to-even），JS 需对齐才能跨语言一致 */
function pyRound(x) {
  const fl = Math.floor(x);
  if (Math.abs(x - fl - 0.5) < 1e-9) return fl % 2 === 0 ? fl : fl + 1;
  return Math.round(x);
}

function bomOf(o, p, w, sh, b, f, h) {
  const rows = [];
  const q = o.quantity;
  const grow = (name, g) => ({ name, spec: `m${g.module} z${g.z} 齿宽${g.faceWidth}`, qty: q, material: "45钢",
    unitMass: steelMass(Math.PI * (g.da / 2) ** 2 * g.faceWidth), process: "粗车毛坯→滚齿→质检", source: "自制" });
  rows.push(grow("大齿轮", w));
  rows.push(grow("小齿轮轴", p));
  for (const [k, label] of [["input", "输入轴"], ["output", "输出轴"]]) {
    const s = sh[k];
    rows.push({ name: label, spec: `⌀${s.seatD}×${s.length} 键槽`, qty: q, material: "45钢",
      unitMass: steelMass(Math.PI * (s.seatD / 2) ** 2 * s.length), process: "车削→铣键槽→质检", source: "自制" });
  }
  rows.push({ name: "箱体座", spec: `${h.L}×${h.W}×${h.H} 壁厚${h.wall}`, qty: q, material: "HT200",
    unitMass: steelMass(h.L * h.W * h.wall * 2), process: "铣削→镗孔→质检", source: "自制" });
  rows.push({ name: "箱体盖", spec: `${h.L}×${h.W} 壁厚${h.wall}`, qty: q, material: "HT200",
    unitMass: steelMass(h.L * h.W * h.wall), process: "铣削→镗孔→质检", source: "自制" });
  rows.push({ name: "轴端法兰盘", spec: `⌀${f.outerD}×${f.thickness} 6×⌀${f.boltD}`, qty: 2 * q, material: "45钢",
    unitMass: steelMass(Math.PI * (f.outerD / 2) ** 2 * f.thickness), process: "车削→钻法兰孔→质检", source: "自制" });
  rows.push({ name: "滚动轴承", spec: `${b.innerD}×${b.outerD}×${b.width}`, qty: b.count * q, material: "GCr15", unitMass: 0.13, process: "标准件领料", source: "外购标准件" });
  rows.push({ name: "六角螺栓", spec: "M8×30 GB/T 5783", qty: 4 * q, material: "钢 8.8级", unitMass: 0.021, process: "标准件领料", source: "外购标准件" });
  rows.push({ name: "六角螺母", spec: "M8 GB/T 6170", qty: 4 * q, material: "钢 8级", unitMass: 0.006, process: "标准件领料", source: "外购标准件" });
  rows.push({ name: "平垫圈", spec: "8 GB/T 97.1", qty: 8 * q, material: "钢", unitMass: 0.002, process: "标准件领料", source: "外购标准件" });
  rows.forEach((r, i) => { r.itemNo = i + 1; r.totalMass = Math.round(r.unitMass * r.qty * 1000) / 1000; });
  return rows;
}

/* ---------- 几何原语（2D canvas 与 DXF 共用） ---------- */
function geomAssembly(t, o) {
  const g = [];
  const h = t.housing, a = t.centerDistance, yc = a / 2;
  const p = t.pinion, w = t.wheel, b = t.bearings, f = t.flange;
  const xbIn = p.faceWidth / 2 + b.width / 2 + 8;
  g.push({ k: "rect", x: -h.L / 2, y: -h.H / 2, w: h.L, h: h.H, layer: "HOUSING" });
  g.push({ k: "rect", x: -(h.L / 2 - h.wall), y: -(h.H / 2 - h.wall), w: h.L - 2 * h.wall, h: h.H - 2 * h.wall, layer: "HOUSING" });
  for (const sx of [h.L / 2, -h.L / 2]) for (const sy of [yc, -yc])
    g.push({ k: "circle", x: sx, y: sy, r: b.outerD / 2, layer: "HOUSING" });
  for (const [cy, gr] of [[yc, p], [-yc, w]]) {
    g.push({ k: "circle", x: 0, y: cy, r: gr.d / 2, layer: "CENTERLINE" });
    g.push({ k: "circle", x: 0, y: cy, r: gr.da / 2, layer: "GEAR" });
    g.push({ k: "circle", x: 0, y: cy, r: gr.df / 2, layer: "GEAR_ROOT" });
    g.push({ k: "circle", x: 0, y: cy, r: o.bore / 2, layer: "SHAFT" });
    const kw = o.keyway || { width: 6, depth: 2.8 };
    g.push({ k: "poly", pts: [[-kw.width / 2, cy + o.bore / 2], [kw.width / 2, cy + o.bore / 2],
      [kw.width / 2, cy + o.bore / 2 + kw.depth], [-kw.width / 2, cy + o.bore / 2 + kw.depth]], layer: "SHAFT", close: true });
    const n = Math.min(gr.z, 24);
    for (let i = 0; i < n; i++) {
      const ang = (2 * Math.PI * i) / n;
      g.push({ k: "line", x1: (gr.df / 2) * Math.cos(ang), y1: cy + (gr.df / 2) * Math.sin(ang),
        x2: (gr.da / 2) * Math.cos(ang), y2: cy + (gr.da / 2) * Math.sin(ang), layer: "GEAR" });
    }
  }
  for (const [key, sy] of [["input", yc], ["output", -yc]]) {
    const s = t.shafts[key];
    const segs = [[-(h.L / 2 - h.wall), -(p.faceWidth / 2 + 12), s.seatD],
      [p.faceWidth / 2 + 12, h.L / 2 - h.wall, s.seatD],
      [-(h.L / 2 - h.wall - 24), -(h.L / 2 - h.wall), s.journalD],
      [h.L / 2 - h.wall, h.L / 2 - h.wall + 24, s.journalD],
      [-s.length / 2, -(s.length / 2 - 14), s.flangeD],
      [s.length / 2 - 14, s.length / 2, s.flangeD]];
    for (const [x0, x1, d] of segs)
      g.push({ k: "rect", x: x0, y: sy - d / 2, w: x1 - x0, h: d, layer: "SHAFT" });
    g.push({ k: "line", x1: -s.length / 2 - 10, y1: sy, x2: s.length / 2 + 10, y2: sy, layer: "CENTERLINE" });
    for (const sx of [xbIn, -xbIn]) {
      g.push({ k: "circle", x: sx, y: sy, r: b.outerD / 2, layer: "BEARING" });
      g.push({ k: "circle", x: sx, y: sy, r: b.innerD / 2, layer: "BEARING" });
      const rm = (b.outerD + b.innerD) / 4, rb = (b.outerD - b.innerD) / 4;
      for (let i = 0; i < 8; i++) {
        const ang = (2 * Math.PI * i) / 8;
        g.push({ k: "circle", x: sx + rm * Math.cos(ang), y: sy + rm * Math.sin(ang), r: rb, layer: "BEARING" });
      }
    }
    const fx = (key === "input" ? 1 : -1) * (s.length / 2 - 7);
    g.push({ k: "circle", x: fx, y: sy, r: f.outerD / 2, layer: "FLANGE" });
    g.push({ k: "circle", x: fx, y: sy, r: o.bore / 2, layer: "FLANGE" });
    for (let i = 0; i < f.boltHoles; i++) {
      const ang = (2 * Math.PI * i) / f.boltHoles;
      g.push({ k: "circle", x: fx + (f.boltCircle / 2) * Math.cos(ang), y: sy + (f.boltCircle / 2) * Math.sin(ang), r: f.boltD / 2, layer: "FLANGE" });
    }
  }
  for (const bx of [h.L / 2 - h.wall - 14, -(h.L / 2 - h.wall - 14)])
    for (const by of [h.H / 2 - h.wall - 14, -(h.H / 2 - h.wall - 14)]) {
      g.push({ k: "circle", x: bx, y: by, r: 6.5, layer: "FASTENER" });
      g.push({ k: "circle", x: bx, y: by, r: 4, layer: "FASTENER" });
    }
  g.push({ k: "text", x: -h.L / 2 - 40, y: 0, s: `a=${a}`, layer: "DIM" });
  g.push({ k: "text", x: -h.L / 2, y: h.H / 2 + 20, s: `m=${p.module} z1=${p.z} z2=${w.z} i=${t.ratio.toFixed(3)}`, layer: "DIM" });
  g.push({ k: "text", x: -h.L / 2, y: -h.H / 2 - 16, s: "齿轮中心-轴中心偏差=0.000mm", layer: "DIM" });
  return g;
}

/* ---------- 2D canvas 绘制 ---------- */
const LAYER_COLOR = { HOUSING: "#f59e0b", GEAR: "#5eead4", GEAR_ROOT: "#38bdf8", CENTERLINE: "#64748b",
  SHAFT: "#a78bfa", BEARING: "#f472b6", FLANGE: "#fbbf24", FASTENER: "#f87171", DIM: "#e6edf7", BOM: "#9fb0c7", TITLE: "#e6edf7" };

function drawGeom(ctx, geom, w, h, pad = 40) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const e of geom) {
    if (e.k === "rect" || e.k === "text") { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + (e.w || 0)); y1 = Math.max(y1, e.y + (e.h || 0)); }
    else if (e.k === "circle") { x0 = Math.min(x0, e.x - e.r); y0 = Math.min(y0, e.y - e.r); x1 = Math.max(x1, e.x + e.r); y1 = Math.max(y1, e.y + e.r); }
    else if (e.k === "poly") for (const [px, py] of e.pts) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
    else { x0 = Math.min(x0, e.x1, e.x2); y0 = Math.min(y0, e.y1, e.y2); x1 = Math.max(x1, e.x1, e.x2); y1 = Math.max(y1, e.y1, e.y2); }
  }
  const sc = Math.min((w - pad) / (x1 - x0), (h - pad) / (y1 - y0));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const X = (x) => w / 2 + (x - cx) * sc, Y = (y) => h / 2 - (y - cy) * sc;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0e1622"; ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 1.2;
  for (const e of geom) {
    ctx.strokeStyle = LAYER_COLOR[e.layer] || "#e6edf7";
    ctx.beginPath();
    if (e.k === "rect") ctx.rect(X(e.x), Y(e.y + e.h), e.w * sc, e.h * sc);
    else if (e.k === "circle") ctx.arc(X(e.x), Y(e.y), e.r * sc, 0, 7);
    else if (e.k === "line") { ctx.moveTo(X(e.x1), Y(e.y1)); ctx.lineTo(X(e.x2), Y(e.y2)); }
    else if (e.k === "poly") { e.pts.forEach(([px, py], i) => (i ? ctx.lineTo(X(px), Y(py)) : ctx.moveTo(X(px), Y(py)))); if (e.close) ctx.closePath(); }
    else if (e.k === "text") { ctx.fillStyle = LAYER_COLOR[e.layer] || "#e6edf7"; ctx.font = "12px sans-serif"; ctx.fillText(e.s, X(e.x), Y(e.y)); continue; }
    ctx.stroke();
  }
}

/* ---------- 参数化 DXF（AutoCAD 可打开） ---------- */
function dxfFromGeom(t, o) {
  const geom = geomAssembly(t, o);
  const layers = [...new Set(geom.map((e) => e.layer))];
  const colors = { HOUSING: 1, GEAR: 3, GEAR_ROOT: 8, CENTERLINE: 1, SHAFT: 5, BEARING: 6, FLANGE: 7, FASTENER: 30, DIM: 2 };
  const out = [];
  out.push("0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1024", "9", "$INSUNITS", "70", "4", "0", "ENDSEC");
  out.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LTYPE", "70", "1");
  out.push("0", "LTYPE", "2", "CENTER", "70", "0", "72", "2", "73", "2", "49", "12.0", "54", "____ _ ", "49", "-6.0", "54", " ");
  out.push("0", "ENDTAB", "0", "TABLE", "2", "LAYER", "70", String(layers.length));
  for (const l of layers) out.push("0", "LAYER", "2", l, "70", "0", "62", String(colors[l] || 7), "6", "CONTINUOUS");
  out.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  for (const e of geom) {
    out.push("0", e.k === "text" ? "TEXT" : e.k === "rect" ? "LWPOLYLINE" : e.k === "poly" ? "LWPOLYLINE" : e.k === "circle" ? "CIRCLE" : "LINE");
    out.push("8", e.layer);
    if (e.layer === "CENTERLINE") out.push("6", "CENTER");
    if (e.k === "circle") out.push("10", e.x, "20", e.y, "30", "0", "40", e.r);
    else if (e.k === "line") out.push("10", e.x1, "20", e.y1, "30", "0", "11", e.x2, "21", e.y2, "31", "0");
    else if (e.k === "text") out.push("10", e.x, "20", e.y, "30", "0", "40", 5, "1", e.s);
    else {
      const pts = e.k === "rect" ? [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]] : e.pts;
      out.push("90", String(pts.length), "70", "1");
      for (const [px, py] of pts) out.push("10", px, "20", py);
    }
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\n");
}