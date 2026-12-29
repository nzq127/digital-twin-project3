/* G5 端到端管道编排 3D：六阶段进度 + 一键全链路动画 + 阶段产物 */
const S = 0.02;
const STAGES = [
  ["order", "1 订单", "MES JSON 订单进入管道（orderId/m/z/a）", "Output_Data/gearbox_order_default.json", "订单 JSON"],
  ["param", "2 参数化", "齿轮计算 d=mz da=m(z+2) df=m(z-2.5)，箱体/轴承/法兰派生", "Output_Data/gearbox_calc_default.json", "计算 JSON"],
  ["astar", "3 排产", "A* 状态搜索出工序优先级（makespan vs 基线）", "Output_Data/schedule_result.json", "排产 JSON"],
  ["exec", "4 执行", "AGV 取料→上料→加工→合装→入库→充电", null, ""],
  ["tele", "5 遥测", "MQTT telemetry/cmd 上报与重排", null, ""],
  ["dash", "6 仪表板", "KPI/甘特/告警呈现，闭环完成", null, ""],
];
let L = null, CALC = null, SCHED = null;
let stage = -1, running = false, speed = 1, msgs = 0;
const nodes = {}, stations = {}, $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
let gearbox = null, agv = null, broker = null, dash = null;
const particles = [];
let pathPts = [], pathIdx = 0;

function wx(x, y, h) { return new THREE.Vector3((x - L.grid.origin[0]) * S - 12, h, (y - L.grid.origin[1]) * S - 5); }
function labelSprite(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(14,22,34,0.85)"; ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = color; ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(4.4, 1.1, 1);
  return sp;
}
function init3d() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  $("cv").appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const d = new THREE.DirectionalLight(0xffffff, 0.8);
  d.position.set(30, 60, 40);
  scene.add(d);
  scene.add(new THREE.GridHelper(200, 100, 0x2a3648, 0x1c2634));
  camera.position.set(18, 16, 28);
  controls.target.set(0, 2, 0);
  controls.update();
}
function build() {
  const zone = (n) => (L.zones.find((z) => z.name === n) || {}).rect;
  const c = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.15, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.2 }));
    box.position.copy(wx((x0 + x1) / 2, (y0 + y1) / 2, 0.08));
    scene.add(box);
  }
  const MACH = [...new Set(SCHED.steps.map((s) => s.machine))];
  const pos = { 滚齿机: [-80, 100], CNC: [0, 100], 质检台: [0, -100], 领料台: [-300, 100], 装配台: [300, 100], 成品库: [580, 100], 充电桩: [810, 60] };
  for (const m of MACH) {
    const [x, y] = pos[m] || [0, 0];
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.4 }));
    box.position.copy(wx(x, y, 1.1));
    scene.add(box);
    stations[m] = box;
    const sp = labelSprite(m, "#5eead4");
    sp.position.copy(wx(x, y, 2.8));
    scene.add(sp);
  }
  const mk = (id, rect, color, label) => {
    const [x, y] = c(rect);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 24),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
    m.position.copy(wx(x, y, 2.4));
    scene.add(m);
    nodes[id] = m;
    const sp = labelSprite(label, "#" + color.toString(16).padStart(6, "0"));
    sp.position.copy(wx(x, y, 4.2));
    scene.add(sp);
  };
  mk("mes", zone("原料库"), 0xf59e0b, "MES 订单源");
  mk("broker", zone("CNC加工"), 0x5eead4, "MQTT Broker");
  mk("dash", zone("充电桩"), 0xa78bfa, "仪表板");
  // 齿轮箱 mini 模型（阶段2出现）
  gearbox = new THREE.Group();
  const K = 0.05;
  const h = CALC.housing;
  gearbox.add(new THREE.Mesh(new THREE.BoxGeometry(h.L * K, h.H * K, h.W * K),
    new THREE.MeshStandardMaterial({ color: 0x556070, transparent: true, opacity: 0.35 })));
  for (const [yy, r, z, col] of [[CALC.centerDistance / 2 * K, CALC.pinion.da / 2 * K, CALC.pinion.z, 0xf59e0b],
    [-CALC.centerDistance / 2 * K, CALC.wheel.da / 2 * K, CALC.wheel.z, 0x2f81f7]]) {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.6, 24),
      new THREE.MeshStandardMaterial({ color: col, metalness: 0.6 }));
    g.rotation.z = Math.PI / 2;
    g.position.y = yy;
    gearbox.add(g);
    for (let i = 0; i < Math.min(z, 24); i++) {
      const a = (2 * Math.PI * i) / Math.min(z, 24);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.3),
        new THREE.MeshStandardMaterial({ color: col }));
      t.position.set(0, yy + Math.cos(a) * (r + 0.15), Math.sin(a) * (r + 0.15));
      t.rotation.x = a;
      gearbox.add(t);
    }
  }
  gearbox.position.copy(wx(300, 0, 2.6));
  gearbox.visible = false;
  scene.add(gearbox);
  agv = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  agv.visible = false;
  scene.add(agv);
  pathPts = [];
  for (let i = 0; i < L.journey.length - 1; i++) {
    const seg = bfs(L.waypoints[L.journey[i]], L.waypoints[L.journey[i + 1]]);
    for (const [cc, rr] of seg) pathPts.push(wx(L.grid.origin[0] + (cc + 0.5) * L.grid.cell, L.grid.origin[1] + (rr + 0.5) * L.grid.cell, 0.4));
  }
  agv.position.copy(pathPts[0] || wx(0, 0, 0.4));
}
function bfs(start, goal) {
  const g = L.grid, cols = g.cols, rows = g.rows;
  const blocked = new Set(L.blocked.map(([c, r]) => c + "," + r));
  const cellOf = (x, y) => [Math.floor((x - g.origin[0]) / g.cell), Math.floor((y - g.origin[1]) / g.cell)];
  const s = cellOf(start[0], start[1]), t = cellOf(goal[0], goal[1]);
  const prev = {}, seen = new Set([s.join(",")]), q = [s];
  while (q.length) {
    const [c, r] = q.shift();
    if (c === t[0] && r === t[1]) break;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr, k = nc + "," + nr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || blocked.has(k) || seen.has(k)) continue;
      seen.add(k); prev[k] = c + "," + r; q.push([nc, nr]);
    }
  }
  const gk = t.join(",");
  if (!(gk in prev)) return [];
  const path = [];
  let cur = gk;
  while (cur) { const [c, r] = cur.split(",").map(Number); path.push([c, r]); cur = prev[cur]; }
  path.reverse();
  return path;
}
function spawnParticle(fromId, topic) {
  const color = { telemetry: 0x5eead4, cmd: 0xa78bfa, temp: 0xf87171 }[topic] || 0x5eead4;
  const p0 = (nodes[fromId] || nodes.mes).position.clone();
  const p1 = nodes.broker.position.clone();
  const p2 = nodes.dash.position.clone();
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  m.position.copy(p0);
  scene.add(m);
  particles.push({ mesh: m, pts: [p0, p1, p2], t: 0 });
  msgs++;
}
function setStage(i) {
  stage = i;
  document.querySelectorAll(".st").forEach((b, bi) => {
    b.className = "st" + (bi < i ? " done" : bi === i ? " act" : "");
  });
  $("stage-desc").textContent = STAGES[i][2];
  gearbox.visible = i >= 1;
  agv.visible = i >= 3;
  if (i === 0) nodes.mes.material.emissiveIntensity = 0.9;
  else nodes.mes.material.emissiveIntensity = 0.25;
  if (i === 5) { nodes.dash.material.emissiveIntensity = 0.9; renderKpi(); }
  else nodes.dash.material.emissiveIntensity = 0.25;
  renderArts();
}
function renderArts() {
  $("arts").innerHTML = STAGES.filter((s, i) => i <= stage && s[3])
    .map((s) => `<a class="badge" href="${s[3]}" download style="text-decoration:none;margin:2px 4px 0 0">${s[4]}</a>`).join("") ||
    '<span class="muted">跑完全链路后逐阶段解锁产物下载</span>';
}
function renderKpi() {
  $("kpi").innerHTML = [
    ["makespan", SCHED.makespan + "h"], ["基线", SCHED.baselineMakespan + "h"],
    ["优化", SCHED.improvementPct + "%"], ["遥测消息", msgs],
    ["BOM 行", CALC.bom.length], ["规则通过", CALC.rules.filter((r) => r.passed).length + "/" + CALC.rules.length],
  ].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
}
let runTimer = null, stepI = 0;
function runAll() {
  if (running) return;
  running = true;
  setStage(0);
  runTimer = setInterval(() => {
    if (stage < 5) setStage(stage + 1);
    else { running = false; clearInterval(runTimer); }
  }, 2600 / speed);
}
function tickFx() {
  if (stage >= 2) {
    const cur = SCHED.steps.find((s) => s.machine && stations[s.machine]);
    for (const m of Object.keys(stations)) stations[m].material.emissiveIntensity = 0;
    if (cur && stage === 2) {
      const s = SCHED.steps[(stepI = (stepI + 1) % SCHED.steps.length)];
      stations[s.machine].material.emissiveIntensity = 0.8;
      stations[s.machine].material.emissive = new THREE.Color(0xfbbf24);
    }
  }
  if (stage >= 3 && pathPts.length) {
    pathIdx = (pathIdx + 0.3 * speed) % pathPts.length;
    agv.position.lerp(pathPts[Math.floor(pathIdx)], 0.5);
  }
  if (stage >= 4 && Math.random() < 0.06 * speed) {
    spawnParticle(Object.keys(stations)[Math.floor(Math.random() * Object.keys(stations).length)], "telemetry");
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += 0.025;
    const seg = Math.min(Math.floor(p.t), 1);
    p.mesh.position.lerpVectors(p.pts[seg], p.pts[seg + 1], p.t - seg);
    if (p.t >= 2) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
}
function animate() { requestAnimationFrame(animate); tickFx(); controls.update(); renderer.render(scene, camera); }
window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
window.addEventListener("DOMContentLoaded", () => {
  init3d();
  $("stages").innerHTML = STAGES.map(([k, label], i) => `<button class="st" data-i="${i}">${label}</button>`).join("");
  document.querySelectorAll(".st").forEach((b) => b.addEventListener("click", () => setStage(+b.dataset.i)));
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/gearbox_calc_default.json").then((r) => r.json()),
    fetch("Output_Data/schedule_result.json").then((r) => r.json())])
    .then(([l, cal, sch]) => {
      L = l; CALC = cal; SCHED = sch;
      build();
      renderKpi(); renderArts();
      $("runall").addEventListener("click", runAll);
      $("reset").addEventListener("click", () => {
        running = false; clearInterval(runTimer); msgs = 0; stage = -1;
        setStage(0); renderKpi();
      });
      $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
      animate();
    });
});