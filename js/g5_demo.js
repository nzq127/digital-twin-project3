/* G5 端到端管道编排 3D v2：暗工业地面+装配线布局+流向箭头+阶段号牌+阶段语义强化+图例+联动
   N1 暗灰地面 N2 站体放大靠带 N3 铭牌加大 N4 箭头+阶段号牌 N5 阶段语义
   N6 图例 N7 KPI联动+阶段条 N8 分区放大 N9 比例参照 N10 视图按钮 N11 装配线布局 */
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
let stage = -1, running = false, speed = 1, msgs = 0, pulseT = 0;
let stripes = [], token = null, tokenT = 0, docMesh = null, platform = null;
const nodes = {}, stations = {}, $ = (id) => document.getElementById(id);
const g5chips = [];
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
let gearbox = null;
const particles = [];

function wx(x, y, h) { return new THREE.Vector3((x - L.grid.origin[0]) * S - 12, h, (y - L.grid.origin[1]) * S - 5); }
function init3d() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x10141b, floor: 0x1a2129, grid: 0x2a3648, gridOpacity: 0.4,
    sky: 0xb8c4d4, ground: 0x10141b, hemi: 0.7, sunIntensity: 0.7 });
  setView5("iso");
}
function setView5(name) {
  if (name === "top") camera.position.set(-5, 40, 0.01);
  else if (name === "front") camera.position.set(-5, 8, 30);
  else camera.position.set(11, 11, 22);
  controls.target.set(-5, 3, 0);
  controls.update();
}
function build() {
  const zone = (n) => (L.zones.find((z) => z.name === n) || {}).rect;
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.1, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.25 }));
    box.position.copy(wx((x0 + x1) / 2, (y0 + y1) / 2, 0.05));
    scene.add(box);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: zc[z.name] }));
    edges.position.copy(box.position);
    scene.add(edges);
  }
  // N11 装配线布局：站按序排传送带两侧
  const MACH = [...new Set(SCHED.steps.map((s) => s.machine))];
  MACH.forEach((m, i) => {
    const bx = -24 + i * 8, bz = i % 2 === 0 ? -3.6 : 3.6;
    const grp = makeMachine(scene, bx, bz, machineTypeFor(m), 1.2);
    grp.userData.pos = new THREE.Vector3(bx, 0, bz);
    stations[m] = grp;
    const sp = chipLabel(m, "#fde68a");
    sp.scale.multiplyScalar(1.5);
    sp.position.set(bx, 3.4, bz + (i % 2 === 0 ? -2.4 : 2.4));
    sp.userData.title = m;
    g5chips.push(sp);
    scene.add(sp);
  });
  const belt = new THREE.Mesh(new THREE.BoxGeometry(56, 0.4, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x44403c, metalness: 0.3, roughness: 0.7 }));
  belt.position.set(0, 0.3, 0);
  scene.add(belt);
  for (let i = 0; i < 14; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xfdba74, emissive: 0xfdba74, emissiveIntensity: 0 }));
    st.position.set(-28 + i * 4, 0.52, 0);
    scene.add(st);
    stripes.push(st);
  }
  // N4 流向箭头 + 阶段号牌
  const up = new THREE.Vector3(0, 1, 0), xp = new THREE.Vector3(1, 0, 0);
  for (let x = -24; x <= 24; x += 8) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 10),
      new THREE.MeshStandardMaterial({ color: 0xfdba74, emissive: 0x7c2d12 }));
    cone.quaternion.setFromUnitVectors(up, xp);
    cone.position.set(x, 0.8, 0);
    scene.add(cone);
  }
  for (let i = 0; i < 6; i++) {
    const sg = chipLabel(String(i + 1), "#fdba74");
    sg.scale.multiplyScalar(1.1);
    sg.position.set(-24 + i * 9.6, 1.8, 2.8);
    scene.add(sg);
  }
  const mk = (id, x, z, label) => {
    const grp = makeMachine(scene, x, z, "station", 1.2);
    scene.add(grp);
    nodes[id] = grp;
    const sp = chipLabel(label, "#e6edf7");
    sp.scale.multiplyScalar(1.5);
    sp.position.set(x, 3.4, z + 2.4);
    sp.userData.title = label;
    g5chips.push(sp);
    scene.add(sp);
  };
  mk("mes", -30, -6, "MES 订单源");
  mk("broker", 0, -7, "MQTT Broker");
  mk("dash", 30, -6, "仪表板");
  // N5 阶段1：订单文档浮起
  docMesh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.15),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfef3c7, emissiveIntensity: 0.2 }));
  docMesh.position.set(-30, 4.6, -6);
  docMesh.visible = false;
  scene.add(docMesh);
  // 齿轮箱 + 上架支架（不沉带）
  platform = new THREE.Mesh(new THREE.BoxGeometry(13, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: 0x374151 }));
  platform.position.set(-8, 0.75, 0);
  platform.visible = false;
  scene.add(platform);
  gearbox = new THREE.Group();
  const K = 0.035;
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
  gearbox.position.set(-8, 0.75 + 0.25 + (h.H * K) / 2, 0);
  gearbox.visible = false;
  scene.add(gearbox);
  token = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.2),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.4 }));
  token.position.set(-24, 0.95, 0);
  token.visible = false;
  scene.add(token);
  // N9 比例参照
  const hum = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 12), bm);
  body.position.y = 0.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), bm);
  head.position.y = 1.5;
  hum.add(body, head);
  hum.position.set(12, 0, 6);
  scene.add(hum);
  const hl = chipLabel("人 1.7m", "#e2e8f0");
  hl.scale.multiplyScalar(1.3);
  hl.position.set(12, 2.4, 6);
  scene.add(hl);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
  bar.position.set(-14, 0.05, 6);
  scene.add(bar);
  const bl = chipLabel("5 m", "#e2e8f0");
  bl.scale.multiplyScalar(1.3);
  bl.position.set(-14, 1.4, 6);
  scene.add(bl);
}
function spawnParticle(fromId, topic) {
  const color = { telemetry: 0x5eead4, cmd: 0xa78bfa, temp: 0xf87171 }[topic] || 0x5eead4;
  const p0 = (nodes[fromId] || nodes.mes).position.clone();
  const p1 = nodes.broker.position.clone();
  const p2 = nodes.dash.position.clone();
  p0.y += 2.0; p1.y += 2.0; p2.y += 2.0;
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  m.position.copy(p0);
  scene.add(m);
  particles.push({ mesh: m, pts: [p0, p1, p2], t: 0 });
  msgs++;
  renderKpi();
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
  $("vp-stage").textContent = "当前阶段：" + STAGES[i][1] + " · " + STAGES[i][2];
  docMesh.visible = i === 0;
  gearbox.visible = i >= 1;
  platform.visible = i >= 1;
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
  pulseT += 0.05;
  if (stage >= 2) {
    for (const m of Object.keys(stations)) setGlow(m, false);
    if (stage === 2) {
      const s = SCHED.steps[(stepI = (stepI + 1) % SCHED.steps.length)];
      setGlow(s.machine, true);
      const st = stripes[stepI % stripes.length];
      st.material.emissiveIntensity = 0.6 + 0.4 * Math.sin(pulseT * 6);
    }
  }
  if (stage >= 3 && token) {
    tokenT += 0.25 * speed;
    token.position.x = -24 + (tokenT % 48);
    let best = null, bd = 1e9;
    for (const m of Object.keys(stations)) {
      const d = Math.abs(stations[m].userData.pos.x - token.position.x);
      if (d < bd) { bd = d; best = m; }
    }
    if (best && bd < 4) setGlow(best, true);
  }
  for (const st of stripes) {
    st.position.x += 0.06 * speed;
    if (st.position.x > 28) st.position.x -= 56;
  }
  if (stage >= 4 && Math.random() < 0.06 * speed) {
    spawnParticle(Object.keys(stations)[Math.floor(Math.random() * Object.keys(stations).length)], "telemetry");
  }
  if (stage === 5 && nodes.dash) {
    nodes.dash.traverse((o) => {
      if (o.isMesh && o.material.emissive) o.material.emissiveIntensity = 0.4 + 0.4 * Math.sin(pulseT * 4);
    });
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += 0.025;
    const seg = Math.min(Math.floor(p.t), 1);
    const f = p.t - seg;
    p.mesh.position.lerpVectors(p.pts[seg], p.pts[seg + 1], f);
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
  $("view-top").addEventListener("click", () => setView5("top"));
  $("view-iso").addEventListener("click", () => setView5("iso"));
  $("view-front").addEventListener("click", () => setView5("front"));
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
        { title: "① 订单：MES 任务单", caption: "车间收到 JSON 订单：m=2、z1=24、z2=72——MES 节点亮起+订单文档浮起。", action: () => setStage(0) },
        { title: "② 参数化：齿轮箱诞生", caption: "齿轮公式算出齿轮副，齿轮箱上架（支架托起，不沉带）。", action: () => setStage(1) },
        { title: "③ 排产：A* 定顺序", caption: "A* 定 11 道工序顺序（18h vs 25h），带面条纹按顺序脉冲+机床亮。", action: () => setStage(2) },
        { title: "④ 执行：零件上 conveyor", caption: "零件 token 沿带逐站移动，当前站点亮（箭头=流向）。", action: () => setStage(3) },
        { title: "⑤ 遥测：状态上报", caption: "各站经 MQTT 发粒子到仪表板，KPI 遥测计数实时涨。", action: () => setStage(4) },
        { title: "⑥ 仪表板：闭环完成", caption: "仪表板节点脉冲+KPI 汇总——数字孪生闭环。", action: () => setStage(5) },
      ], { accent: "#fdba74", border: "#c2410c" });
      const hm = location.hash.match(/s(\d)/);
      if (hm) setStage(+hm[1]);
      animate();
    });
});