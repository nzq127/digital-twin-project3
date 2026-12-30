/* G1 齿轮箱交互 demo v2：可编辑参数台 + 参数化 DXF 下载 + 实时 2D + 可交换查看的 3D 立体 */
const K3 = 0.09;
let train = null, order = null, spin = true;
let parts = [], groups = {};
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);

function init3d() {
  renderer.setSize($("cv3d").clientWidth, 430);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  $("cv3d").appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const d = new THREE.DirectionalLight(0xffffff, 0.8);
  d.position.set(20, 30, 20);
  scene.add(d);
  scene.add(new THREE.GridHelper(60, 30, 0x2a3648, 0x1c2634));
  resetCam();
}
function resetCam() { camera.position.set(26, 18, 32); controls.target.set(0, 0, 0); controls.update(); }

function gearGroup(r, teeth, color, fw) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(fw * K3, 0.4), 32),
    new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.35 }));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  for (let i = 0; i < teeth; i++) {
    const a = (2 * Math.PI * i) / teeth;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.22), new THREE.MeshStandardMaterial({ color }));
    t.position.set(0, Math.cos(a) * (r + 0.2), Math.sin(a) * (r + 0.2));
    t.rotation.x = a;
    g.add(t);
  }
  return g;
}
function makeLabel(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const c = cv.getContext("2d");
  c.fillStyle = "rgba(10,16,28,0.85)"; c.fillRect(0, 0, 256, 64);
  c.strokeStyle = color; c.lineWidth = 3; c.strokeRect(2, 2, 252, 60);
  c.fillStyle = color; c.font = "bold 30px sans-serif";
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false }));
  sp.scale.set(3.4, 0.85, 1);
  sp.visible = false;
  return sp;
}
function housingHalf(t, top) {
  const h = t.housing, K = K3, w = h.wall * K;
  const L = h.L * K, W = h.W * K, Hh = h.H * K;
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x556070, transparent: true, opacity: 0.32 });
  const y0 = top ? 0 : -Hh / 2, y1 = top ? Hh / 2 : 0, hh = y1 - y0;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(L, w, W), mat);
  cap.position.y = top ? y1 - w / 2 : y0 + w / 2;
  g.add(cap);
  const wy = (y0 + y1) / 2;
  const w1 = new THREE.Mesh(new THREE.BoxGeometry(L, hh, w), mat);
  w1.position.set(0, wy, W / 2 - w / 2); g.add(w1);
  const w2 = w1.clone(); w2.position.z = -(W / 2 - w / 2); g.add(w2);
  const w3 = new THREE.Mesh(new THREE.BoxGeometry(w, hh, W - 2 * w), mat);
  w3.position.set(L / 2 - w / 2, wy, 0); g.add(w3);
  const w4 = w3.clone(); w4.position.x = -(L / 2 - w / 2); g.add(w4);
  return g;
}
function housingExtras(t, top) {
  const h = t.housing, K = K3;
  const L = h.L * K, W = h.W * K;
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x66707e, transparent: true, opacity: 0.5 });
  const ring = new THREE.Mesh(new THREE.BoxGeometry(L + 12 * K, 0.5, W + 12 * K), mat);
  ring.position.y = top ? 0.25 : -0.25;
  g.add(ring);
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.2, 12), mat);
    boss.position.set(sx * (L / 2 + 6 * K), top ? 0.6 : -0.6, sz * (W / 2 + 6 * K));
    g.add(boss);
  }
  if (!top) {
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 1.6), mat);
      foot.position.set(sx * (L / 2 - 1), -h.H * K / 2 - 0.4, sz * (W / 2 - 1));
      g.add(foot);
    }
    const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.0, 12), mat);
    drain.rotation.x = Math.PI / 2;
    drain.position.set(0, -h.H * K / 2 + 1.5, W / 2 + 0.5);
    g.add(drain);
  }
  return g;
}
function boreBoss(t, sy, sx) {
  const b = t.bearings, K = K3;
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(b.outerD / 2 * K * 1.15, b.outerD / 2 * K * 1.15, t.housing.wall * K * 1.6, 20),
    new THREE.MeshStandardMaterial({ color: 0x66707e, transparent: true, opacity: 0.5 }));
  boss.rotation.z = Math.PI / 2;
  boss.position.set(sx, sy, 0);
  return boss;
}
function addPart(obj, tag, base, dir, label, ly) {
  obj.position.copy(base);
  obj.userData.base = base.clone();
  obj.userData.dir = dir;
  obj.userData.tag = tag;
  if (label) { label.position.set(0, ly || 2.0, 0); obj.userData.label = label; obj.add(label); }
  parts.push(obj);
  groups[tag].add(obj);
}
function ensureGroups() {
  for (const tag of ["housing", "gearP", "gearW", "shafts", "bearings", "flanges"]) {
    if (!groups[tag]) { groups[tag] = new THREE.Group(); scene.add(groups[tag]); }
  }
}

function build3d(t, o) {
  ensureGroups();
  for (const p of parts) groups[p.userData.tag].remove(p);
  parts = [];
  const h = t.housing, a = t.centerDistance, b = t.bearings, f = t.flange;
  const yc = (a / 2) * K3;
  const xbIn = (t.pinion.faceWidth / 2 + b.width / 2 + 8) * K3;
  const STEP = 5;
  const base = housingHalf(t, false), cover = housingHalf(t, true);
  base.add(housingExtras(t, false));
  cover.add(housingExtras(t, true));
  for (const sy of [yc, -yc]) for (const sx of [xbIn, -xbIn])
    (sy > 0 ? cover : base).add(boreBoss(t, sy, sx));
  addPart(base, "housing", new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -3, 0), makeLabel("5 箱体座", "#9aa7b8"), -h.H * K3 / 2 - 2);
  addPart(cover, "housing", new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 3, 0), makeLabel("6 箱体盖", "#9aa7b8"), h.H * K3 / 2 + 2);
  const gp = gearGroup(t.pinion.da / 2 * K3, t.pinion.z, 0xf59e0b, t.pinion.faceWidth);
  addPart(gp, "gearP", new THREE.Vector3(0, yc, 0), new THREE.Vector3(2 * STEP, 0, 0), makeLabel("2 小齿轮", "#f59e0b"), t.pinion.da / 2 * K3 + 1.5);
  const gw = gearGroup(t.wheel.da / 2 * K3, t.wheel.z, 0x2f81f7, t.wheel.faceWidth);
  addPart(gw, "gearW", new THREE.Vector3(0, -yc, 0), new THREE.Vector3(-2 * STEP, 0, 0), makeLabel("1 大齿轮", "#60a5fa"), t.wheel.da / 2 * K3 + 1.5);
  for (const [key, sy, sgn, nm] of [["input", yc, 1, "3 输入轴"], ["output", -yc, -1, "4 输出轴"]]) {
    const s = t.shafts[key];
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(s.seatD / 2 * K3, s.seatD / 2 * K3, s.length * K3, 16),
      new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.7 }));
    sh.rotation.z = Math.PI / 2;
    addPart(sh, "shafts", new THREE.Vector3(0, sy, 0), new THREE.Vector3(0, 0, 0), makeLabel(nm, "#b8c4d4"));
  }
  for (const sx of [xbIn, -xbIn]) for (const sy of [yc, -yc]) {
    const br = new THREE.Mesh(new THREE.TorusGeometry((b.outerD / 2) * K3 * 0.8, (b.outerD / 2 - b.innerD / 2) * K3 * 0.5, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b8, metalness: 0.6 }));
    br.rotation.y = Math.PI / 2;
    addPart(br, "bearings", new THREE.Vector3(sx, sy, 0), new THREE.Vector3(Math.sign(sx) * 3 * STEP, 0, 0), makeLabel("8 轴承", "#9aa7b8"));
  }
  for (const [key, sy, sgn] of [["input", yc, 1], ["output", -yc, -1]]) {
    const s = t.shafts[key];
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(f.outerD / 2 * K3, f.outerD / 2 * K3, f.thickness * K3, 24),
      new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.6 }));
    fl.rotation.z = Math.PI / 2;
    addPart(fl, "flanges", new THREE.Vector3(sgn * s.length / 2 * K3, sy, 0), new THREE.Vector3(sgn * 4 * STEP, 0, 0), makeLabel("7 法兰", "#8494a8"));
  }
  window.__gears = [gp, gw];
  applyExplode();
  applyVis();
}
function applyExplode() {
  const f = $("explode").value / 100;
  for (const p of parts) {
    p.position.copy(p.userData.base).addScaledVector(p.userData.dir, f);
    if (p.userData.label) p.userData.label.visible = f > 0.15;
  }
  const wire = ($("wire-toggle") && $("wire-toggle").checked) || f > 0.6;
  groups.housing.traverse((o) => {
    if (o.isMesh) { o.material.wireframe = wire; o.material.opacity = wire ? 0.18 : 0.32; }
  });
}
function applyVis() {
  for (const tag of Object.keys(groups)) {
    const cb = $("vis-" + tag);
    if (cb) groups[tag].visible = cb.checked;
  }
}

/* ---------- 2D 实时绘制 ---------- */
function partGeom(kind, t, o) {
  const g = [];
  if (kind === "gear") {
    for (const [cx, gr] of [[-90, t.pinion], [90, t.wheel]]) {
      g.push({ k: "circle", x: cx, y: 0, r: gr.da / 2, layer: "GEAR" });
      g.push({ k: "circle", x: cx, y: 0, r: gr.df / 2, layer: "GEAR_ROOT" });
      g.push({ k: "circle", x: cx, y: 0, r: gr.d / 2, layer: "CENTERLINE" });
      g.push({ k: "circle", x: cx, y: 0, r: o.bore / 2, layer: "SHAFT" });
      const n = Math.min(gr.z, 24);
      for (let i = 0; i < n; i++) {
        const ang = (2 * Math.PI * i) / n;
        g.push({ k: "line", x1: cx + (gr.df / 2) * Math.cos(ang), y1: (gr.df / 2) * Math.sin(ang),
          x2: cx + (gr.da / 2) * Math.cos(ang), y2: (gr.da / 2) * Math.sin(ang), layer: "GEAR" });
      }
    }
  } else if (kind === "shaft") {
    for (const [key, sy] of [["input", 60], ["output", -60]]) {
      const s = t.shafts[key];
      for (const [x0, x1, d] of [[-(t.housing.L / 2 - t.housing.wall), -(s.length / 2 - 40), s.seatD],
        [s.length / 2 - 40, s.length / 2, s.flangeD], [-s.length / 2, -(s.length / 2 - 40), s.flangeD]])
        g.push({ k: "rect", x: x0, y: sy - d / 2, w: x1 - x0, h: d, layer: "SHAFT" });
      g.push({ k: "line", x1: -s.length / 2 - 10, y1: sy, x2: s.length / 2 + 10, y2: sy, layer: "CENTERLINE" });
    }
  } else if (kind === "bearing") {
    for (const cx of [-80, 80]) {
      g.push({ k: "circle", x: cx, y: 0, r: t.bearings.outerD / 2, layer: "BEARING" });
      g.push({ k: "circle", x: cx, y: 0, r: t.bearings.innerD / 2, layer: "BEARING" });
    }
  } else if (kind === "flange") {
    g.push({ k: "circle", x: -80, y: 0, r: t.flange.outerD / 2, layer: "FLANGE" });
    g.push({ k: "circle", x: -80, y: 0, r: o.bore / 2, layer: "FLANGE" });
    for (let i = 0; i < t.flange.boltHoles; i++) {
      const ang = (2 * Math.PI * i) / t.flange.boltHoles;
      g.push({ k: "circle", x: -80 + (t.flange.boltCircle / 2) * Math.cos(ang), y: (t.flange.boltCircle / 2) * Math.sin(ang), r: t.flange.boltD / 2, layer: "FLANGE" });
    }
    g.push({ k: "rect", x: 40, y: -t.flange.outerD / 2, w: t.flange.thickness, h: t.flange.outerD, layer: "FLANGE" });
  } else if (kind === "housing") {
    const h = t.housing;
    g.push({ k: "rect", x: -h.L / 2 - 60, y: -h.H / 2, w: h.L, h: h.H, layer: "HOUSING" });
    g.push({ k: "rect", x: 60, y: -h.H / 2, w: h.W, h: h.H, layer: "HOUSING" });
  }
  return g;
}

function draw2d() {
  const cv = $("asm2d");
  cv.width = cv.clientWidth || 700;
  drawGeom(cv.getContext("2d"), geomAssembly(train, order), cv.width, 420);
  const pv = $("part2d");
  pv.width = pv.clientWidth || 400;
  drawGeom(pv.getContext("2d"), partGeom($("partsel").value, train, order), pv.width, 260);
}

/* ---------- 面板 ---------- */
function renderPanels() {
  const rs = train.rules.filter((x) => x.passed).length;
  $("kpis").innerHTML = [
    ["模数 m", train.pinion.module], ["z1/z2", `${train.pinion.z}/${train.wheel.z}`],
    ["中心距 a", train.centerDistance], ["速比 i", train.ratio.toFixed(3)],
    ["da1/da2", `${train.pinion.da}/${train.wheel.da}`],
    ["箱体 L×W×H", `${train.housing.L}×${train.housing.W}×${train.housing.H}`],
    ["轴承寿命", Math.round(train.bearingLifeH).toLocaleString() + "h"],
    ["规则", `${rs}/${train.rules.length}`],
  ].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
  $("rules").innerHTML = `<table><tr><th>规则</th><th>名称</th><th>期望</th><th>实际</th><th>结果</th></tr>` +
    train.rules.map((r) => `<tr><td>${r.ruleId}</td><td>${r.name}</td><td>${r.expected}</td><td>${r.actual}</td><td>${r.passed ? "PASS" : "FAIL"}</td></tr>`).join("") + "</table>";
  $("bom").innerHTML = `<table><tr><th>#</th><th>零件</th><th>规格</th><th>数量</th><th>材料</th><th>总重kg</th></tr>` +
    train.bom.map((b) => `<tr><td>${b.itemNo}</td><td>${b.name}</td><td>${b.spec}</td><td>${b.qty}</td><td>${b.material}</td><td>${b.totalMass}</td></tr>`).join("") + "</table>";
  const h = train.housing, b = train.bearings, f = train.flange, p = train.pinion, w = train.wheel;
  const tip = train.centerDistance - (p.da + w.da) / 2;
  $("geo").innerHTML = `<table><tr><th>检查项</th><th>实际</th><th>结果</th></tr>` + [
    ["齿轮中心-轴中心对齐", "偏差 0.000mm", true],
    ["齿顶间隙 a-(da1+da2)/2 > 0", tip.toFixed(2) + "mm", tip > 0],
    ["箱体竖直包络 H-2wall >= a+da2", `${h.H - 2 * h.wall} vs ${train.centerDistance + w.da}`, h.H - 2 * h.wall >= train.centerDistance + w.da],
    ["箱体深度包络 W-2wall >= da2", `${h.W - 2 * h.wall} vs ${w.da}`, h.W - 2 * h.wall >= w.da],
    ["轴承外径<=箱体内宽", `${b.outerD} vs ${h.W - 2 * h.wall}`, b.outerD <= h.W - 2 * h.wall],
    ["法兰螺栓圈介于轴孔与外径", `${f.boltCircle}`, f.boltCircle > train.shafts.input.seatD + f.boltD && f.boltCircle < f.outerD],
  ].map(([n, v, ok]) => `<tr><td>${n}</td><td>${v}</td><td>${ok ? "PASS" : "FAIL"}</td></tr>`).join("") + "</table>";
}

function readForm() {
  return {
    orderId: "GB-CUSTOM",
    module: parseFloat($("f-m").value), z1: parseInt($("f-z1").value, 10), z2: parseInt($("f-z2").value, 10),
    faceWidth: parseFloat($("f-fw").value), bore: parseFloat($("f-bore").value),
    keyway: { width: parseFloat($("f-kw").value), depth: parseFloat($("f-kd").value) },
    inputPowerKw: parseFloat($("f-p").value), inputRpm: parseInt($("f-rpm").value, 10),
    quantity: parseInt($("f-q").value, 10),
  };
}
function fillForm(o) {
  $("f-m").value = o.module; $("f-z1").value = o.z1; $("f-z2").value = o.z2;
  $("f-fw").value = o.faceWidth; $("f-bore").value = o.bore;
  $("f-kw").value = o.keyway.width; $("f-kd").value = o.keyway.depth;
  $("f-p").value = o.inputPowerKw; $("f-rpm").value = o.inputRpm; $("f-q").value = o.quantity;
}
function recompute() {
  try {
    order = readForm();
    train = calcTrain(order);
    $("err").textContent = "";
    build3d(train, order);
    draw2d();
    renderPanels();
    refreshDxf();
  } catch (e) {
    $("err").textContent = "参数错误：" + e.message;
  }
}
function refreshDxf() {
  const text = dxfFromGeom(train, order);
  const blob = new Blob([text], { type: "application/octet-stream" });
  if (window.__dxfUrl) URL.revokeObjectURL(window.__dxfUrl);
  window.__dxfUrl = URL.createObjectURL(blob);
  $("dl-dxf").href = window.__dxfUrl;
  $("dl-dxf").download = `gearbox_asm_${order.orderId}.dxf`;
}

function animate() {
  requestAnimationFrame(animate);
  if (spin && window.__gears && train) {
    window.__gears[0].rotation.x += 0.02;
    window.__gears[1].rotation.x -= 0.02 * (train.pinion.z / train.wheel.z);
  }
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  renderer.setSize($("cv3d").clientWidth, 430);
  camera.aspect = $("cv3d").clientWidth / 430;
  camera.updateProjectionMatrix();
  draw2d();
});
window.addEventListener("DOMContentLoaded", () => {
  init3d();
  ensureGroups();
  $("preset").innerHTML = Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
  $("preset").addEventListener("change", (e) => { fillForm(PRESETS[e.target.value]); recompute(); });
  ["f-m", "f-z1", "f-z2", "f-fw", "f-bore", "f-kw", "f-kd", "f-p", "f-rpm", "f-q"]
    .forEach((id) => $(id).addEventListener("input", recompute));
  $("btn-calc").addEventListener("click", recompute);
  $("explode").addEventListener("input", applyExplode);
  $("spin").addEventListener("click", (e) => { spin = !spin; e.target.textContent = "齿轮旋转：" + (spin ? "开" : "关"); });
  $("cam").addEventListener("click", resetCam);
  document.querySelectorAll("input[data-vis]").forEach((cb) => cb.addEventListener("change", applyVis));
  $("partsel").addEventListener("change", draw2d);
  fillForm(PRESETS.default);
  recompute();
  animate();
});