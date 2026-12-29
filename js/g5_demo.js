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
let stripes = [], token = null, tokenT = 0;
const nodes = {}, stations = {}, $ = (id) => document.getElementById(id);
const g5chips = [];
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
  renderer.shadowMap.enabled = true;
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x241a12, floor: 0x3a2f26, grid: 0x584a38, gridOpacity: 0.25,
    sky: 0xffd9b0, ground: 0x2a1d12, hemi: 0.8, sunIntensity: 0.9 });
  camera.position.set(0, 10, 34);
  controls.target.set(0, 2, 0);
  controls.update();
}
function build() {
  const zone = (n) => (L.zones.find((z) => z.name === n) || {}).rect;
  const c = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.1, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.15 }));
    box.position.copy(wx((x0 + x1) / 2, (y0 + y1) / 2, 0.05));
    scene.add(box);
  }
  const MACH = [...new Set(SCHED.steps.map((s) => s.machine))];
  for (const m of MACH) {
    const i = MACH.indexOf(m);
    const bx = -24 + i * 8;
    const grp = makeMachine(scene, bx, 0, machineTypeFor(m));
    stations[m] = grp;
    const sp = chipLabel(m, "#fdba74");
    sp.position.set(bx + 1.2, 2.2, 1.6);
    sp.userData.pkg = PKG_GEARBOX;
    sp.userData.title = m;
    g5chips.push(sp);
    scene.add(sp);
  }
  const belt = new THREE.Mesh(new THREE.BoxGeometry(56, 0.4, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x44403c, metalness: 0.3, roughness: 0.7 }));
  belt.position.set(0, 0.3, 0);
  scene.add(belt);
  for (let i = 0; i < 14; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xfdba74 }));
    st.position.set(-28 + i * 4, 0.52, 0);
    scene.add(st);
    stripes.push(st);
  }
  const mk = (id, x, z, label) => {
    const grp = makeMachine(scene, x, z, "station");
    scene.add(grp);
    nodes[id] = grp;
    const sp = chipLabel(label, "#e6edf7");
    sp.position.set(x + 1.2, 2.2, z + 1.6);
    sp.userData.pkg = PKG_WORKSHOP;
    sp.userData.title = label;
    g5chips.push(sp);
    scene.add(sp);
  };
  mk("mes", -30, -6, "MES 订单源");
  mk("broker", 0, -6, "MQTT Broker");
  mk("dash", 30, -6, "仪表板");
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
  gearbox.position.set(-8, 2.8, 0);
  gearbox.visible = false;
  scene.add(gearbox);
  token = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.4 }));
  token.position.set(-24, 0.95, 0);
  token.visible = false;
  scene.add(token);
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
  p0.y += 2.0; p1.y += 2.0; p2.y += 2.0;
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  m.position.copy(p0);
  scene.add(m);
  particles.push({ mesh: m, pts: [p0, p1, p2], t: 0 });
  msgs++;
}
function glow(grp, on) {
  if (!grp) return;
  grp.traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshStandardMaterial({
      color: on ? 0xfbbf24 : 0xb9c2cc, metalness: 0.5, roughness: 0.45,
      emissive: on ? 0x6b4a00 : 0x000000, emissiveIntensity: on ? 0.8 : 0,
    });
  });
}
const nodeGlow = (id, on) => glow(nodes[id], on);
const setGlow = (m, on) => glow(stations[m], on);
function setStage(i) {
  stage = i;
  document.querySelectorAll(".st").forEach((b, bi) => {
    b.className = "st" + (bi < i ? " done" : bi === i ? " act" : "");
  });
  const sd = $("stage-desc");
  if (sd) sd.textContent = STAGES[i][2];
  gearbox.visible = i >= 1;
  if (token) token.visible = i >= 3;
  nodeGlow("mes", i === 0);
  nodeGlow("dash", i === 5);
  if (i === 5) renderKpi();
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
    for (const m of Object.keys(stations)) setGlow(m, false);
    if (stage === 2) {
      const s = SCHED.steps[(stepI = (stepI + 1) % SCHED.steps.length)];
      setGlow(s.machine, true);
    }
  }
  if (stage >= 3 && token) {
    tokenT += 0.25 * speed;
    token.position.x = -24 + (tokenT % 48);
  }
  for (const st of stripes) {
    st.position.x += 0.06 * speed;
    if (st.position.x > 28) st.position.x -= 56;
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
      const ray5 = new THREE.Raycaster(), m5 = new THREE.Vector2();
  renderer.domElement.addEventListener("click", (e) => {
    m5.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray5.setFromCamera(m5, camera);
    const hits = ray5.intersectObjects(g5chips, false);
    if (hits.length) openCadPopup(hits[0].object.userData.title, hits[0].object.userData.pkg);
  });
  $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
      createTour([
        { title: "① 订单：MES 任务单", caption: "车间收到 JSON 订单：m=2、z1=24、z2=72——整条管道的起点。", action: () => setStage(0) },
        { title: "② 参数化：齿轮箱诞生", caption: "齿轮公式 d=mz、da=m(z+2) 算出齿轮副，传送带上出现齿轮箱模型。", action: () => setStage(1) },
        { title: "③ 排产：A* 定顺序", caption: "A* 搜索决定 11 道工序顺序（18h vs 基线 25h），机床站依次点亮。", action: () => setStage(2) },
        { title: "④ 执行：零件上 conveyor", caption: "零件 token 沿传送带逐站移动：取料→加工→合装→入库→充电。", action: () => setStage(3) },
        { title: "⑤ 遥测：状态上报", caption: "各站把温度/进度经 MQTT 发给 Broker，粒子飞向仪表板。", action: () => setStage(4) },
        { title: "⑥ 仪表板：闭环完成", caption: "KPI 汇总：makespan 18h、优化 28%、BOM 11 行——数字孪生闭环。", action: () => setStage(5) },
      ], { accent: "#fdba74", border: "#c2410c" });
      animate();
    });
});