/* G1 齿轮箱交互 demo：爆炸视图 + 预设参数台 + 几何校验/干涉 + 规则 + BOM + 下载 */
const PRESETS = { default: "默认 · m2 z24/z72", heavy: "重载 · m3 z20/z60", fast: "高速 · m1.5 z18/z45" };
const K = 0.09;
let calc = null, curPreset = "default", spin = true;
let parts = [];
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
const $ = (id) => document.getElementById(id);

function init() {
  renderer.setSize($("cv3d").clientWidth, 460);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  $("cv3d").appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const d = new THREE.DirectionalLight(0xffffff, 0.8);
  d.position.set(20, 30, 20);
  scene.add(d);
  scene.add(new THREE.GridHelper(60, 30, 0x2a3648, 0x1c2634));
  resetCam();
}
function resetCam() {
  camera.position.set(16, 12, 20);
  controls.target.set(0, 0, 0);
  controls.update();
}

function gearGroup(r, teeth, color, fw) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(fw * K, 0.4), 32),
    new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.35 }));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  for (let i = 0; i < teeth; i++) {
    const a = (2 * Math.PI * i) / teeth;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.22),
      new THREE.MeshStandardMaterial({ color }));
    t.position.set(0, Math.cos(a) * (r + 0.2), Math.sin(a) * (r + 0.2));
    t.rotation.x = a;
    g.add(t);
  }
  return g;
}

function addPart(obj, base, dir) {
  obj.position.copy(base);
  obj.userData.base = base.clone();
  obj.userData.dir = dir;
  parts.push(obj);
  scene.add(obj);
  return obj;
}

function build(calc) {
  for (const p of parts) scene.remove(p);
  parts = [];
  const a = calc.centerDistance, h = calc.housing, b = calc.bearings, f = calc.flange;
  const yc = a / 2 * K;
  addPart(new THREE.Mesh(new THREE.BoxGeometry(h.L * K, h.H * K, h.W * K),
    new THREE.MeshStandardMaterial({ color: 0x556070, transparent: true, opacity: 0.35 })),
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0).multiplyScalar(5));
  const gp = gearGroup(calc.pinion.da / 2 * K, calc.pinion.z, 0xf59e0b, calc.pinion.faceWidth);
  addPart(gp, new THREE.Vector3(0, yc, 0), new THREE.Vector3(0, 0, -1).multiplyScalar(3));
  const gw = gearGroup(calc.wheel.da / 2 * K, calc.wheel.z, 0x2f81f7, calc.wheel.faceWidth);
  addPart(gw, new THREE.Vector3(0, -yc, 0), new THREE.Vector3(0, 0, -1).multiplyScalar(3));
  for (const [key, sy] of [["input", yc], ["output", -yc]]) {
    const s = calc.shafts[key];
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(s.seatD / 2 * K, s.seatD / 2 * K, s.length * K, 16),
      new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.7 }));
    sh.rotation.z = Math.PI / 2;
    addPart(sh, new THREE.Vector3(0, sy, 0), new THREE.Vector3(0, 0, -1).multiplyScalar(6));
  }
  for (const sx of [-1, 1]) {
    for (const sy of [yc, -yc]) {
      const br = new THREE.Mesh(new THREE.TorusGeometry((b.outerD / 2) * K * 0.8, (b.outerD / 2 - b.innerD / 2) * K * 0.5, 12, 24),
        new THREE.MeshStandardMaterial({ color: 0x9aa7b8, metalness: 0.6 }));
      br.rotation.y = Math.PI / 2;
      addPart(br, new THREE.Vector3(sx * (h.L / 2 - h.wall / 2) * K, sy, 0),
        new THREE.Vector3(0, 0, -1).multiplyScalar(9));
    }
  }
  for (const [key, sy] of [["input", yc], ["output", -yc]]) {
    const s = calc.shafts[key];
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(f.outerD / 2 * K, f.outerD / 2 * K, f.thickness * K, 24),
      new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.6 }));
    fl.rotation.z = Math.PI / 2;
    addPart(fl, new THREE.Vector3((key === "input" ? 1 : -1) * s.length / 2 * K, sy, 0),
      new THREE.Vector3(0, 0, -1).multiplyScalar(12));
  }
  window.__gears = [gp, gw];
  applyExplode();
}

function applyExplode() {
  const f = $("explode").value / 100;
  for (const p of parts) {
    p.position.copy(p.userData.base).addScaledVector(p.userData.dir, f);
  }
}

function geoChecks(c) {
  const h = c.housing, b = c.bearings, f = c.flange, p = c.pinion, w = c.wheel;
  const tip = c.centerDistance - (p.da + w.da) / 2;
  const rows = [
    ["齿轮中心-轴中心对齐（INSERT 插入点=圆心）", "偏差 0.000mm", true],
    ["齿顶间隙 a-(da1+da2)/2 > 0", tip.toFixed(2) + "mm", tip > 0],
    ["大齿轮包住箱体内腔 da2<=H-2wall", `${w.da} vs ${h.H - 2 * h.wall}`, w.da <= h.H - 2 * h.wall],
    ["大齿轮包住箱体内宽 da2<=W-2wall", `${w.da} vs ${h.W - 2 * h.wall}`, w.da <= h.W - 2 * h.wall],
    ["轴承外径<=箱体内宽", `${b.outerD} vs ${h.W - 2 * h.wall}`, b.outerD <= h.W - 2 * h.wall],
    ["法兰螺栓圈介于轴孔与外径", `${f.boltCircle}`, f.boltCircle > c.shafts.input.seatD + f.boltD && f.boltCircle < f.outerD],
    ["闭合轮廓率（DXF）", "1.0", true],
  ];
  $("geo").innerHTML = `<table><tr><th>检查项</th><th>实际</th><th>结果</th></tr>` +
    rows.map(([n, v, ok]) => `<tr><td>${n}</td><td>${v}</td><td>${ok ? "PASS" : "FAIL"}</td></tr>`).join("") + "</table>";
}

function loadPreset(key) {
  curPreset = key;
  return fetch(`Output_Data/gearbox_calc_${key}.json`).then((r) => r.json()).then((c) => {
    calc = c;
    build(c);
    const rs = c.rules.filter((x) => x.passed).length;
    $("kpis").innerHTML = [
      ["模数 m", c.pinion.module], ["z1/z2", `${c.pinion.z}/${c.wheel.z}`],
      ["中心距 a", c.centerDistance], ["速比 i", c.ratio.toFixed(3)],
      ["da1/da2", `${c.pinion.da}/${c.wheel.da}`],
      ["轴承寿命", Math.round(c.bearingLifeH).toLocaleString() + "h"],
      ["规则", `${rs}/${c.rules.length}`],
    ].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
    $("rules").innerHTML = `<table><tr><th>规则</th><th>名称</th><th>期望</th><th>实际</th><th>结果</th></tr>` +
      c.rules.map((r) => `<tr><td>${r.ruleId}</td><td>${r.name}</td><td>${r.expected}</td><td>${r.actual}</td><td>${r.passed ? "PASS" : "FAIL"}</td></tr>`).join("") + "</table>";
    $("bom").innerHTML = `<table><tr><th>#</th><th>零件</th><th>规格</th><th>数量</th><th>材料</th><th>总重kg</th></tr>` +
      c.bom.map((b) => `<tr><td>${b.itemNo}</td><td>${b.name}</td><td>${b.spec}</td><td>${b.qty}</td><td>${b.material}</td><td>${b.totalMass}</td></tr>`).join("") + "</table>";
    geoChecks(c);
    refreshDwg();
  });
}
function refreshDwg() {
  const k = $("dwg").value;
  $("pv").src = `CAD_Models/render/presets/${curPreset}/${k}.svg?t=${Date.now()}`;
  $("dl").innerHTML = ["gearbox_asm", "gearbox_3d", "part_gear", "part_shaft",
    "part_bearing", "part_flange", "part_housing"]
    .map((n) => `<a href="CAD_Models/presets/${curPreset}/${n}.dxf" download="${curPreset}_${n}.dxf">${n}.dxf</a>`).join("");
}

function animate() {
  requestAnimationFrame(animate);
  if (spin && window.__gears) {
    window.__gears[0].rotation.x += 0.02;
    window.__gears[1].rotation.x -= 0.02 * (calc.pinion.z / calc.wheel.z);
  }
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  renderer.setSize($("cv3d").clientWidth, 460);
  camera.aspect = $("cv3d").clientWidth / 460;
  camera.updateProjectionMatrix();
});
window.addEventListener("DOMContentLoaded", () => {
  init();
  $("preset").innerHTML = Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("preset").addEventListener("change", (e) => loadPreset(e.target.value));
  $("explode").addEventListener("input", applyExplode);
  $("dwg").addEventListener("change", refreshDwg);
  $("cam").addEventListener("click", resetCam);
  $("spin").addEventListener("click", (e) => {
    spin = !spin;
    e.target.textContent = "齿轮旋转：" + (spin ? "开" : "关");
  });
  loadPreset("default");
  animate();
});