/* G2 数据管道 3D 透视 v3：实体设备+比例参照+顶视默认+阶段动画+图例+箭头拖尾+hover+聚焦
   F1 实体设备 F2 比例参照 F3 顶视/视图按钮 F4 大标签+hover F5 阶段动画
   F6 图例 F7 箭头+AGV拖尾 F8 视口标题 F9 hover高亮 F10 阶段聚焦压暗 */
const S = 0.02;
let L = null, Q = null, CSV = null, running = false, speed = 1;
let stage = 4, agv = null, pathPts = [], pathIdx = 0, scanDot = null, scanT = 0;
let scanLine = null, journeyPts = [], trailLine = null, trailPts = [];
let arrows = [], voxels = [], machineGroups = [], zoneMats = [], edgeMats = [], wpMarks = [];
let reveal3 = 0, reveal4 = 0, scanX = 0, wx0 = 0, wx1 = 0, wz0 = 0, wz1 = 0;
const layers = { boxes: null, voxels: null, journey: null, wp: null };
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
const clock = new THREE.Clock();

function init() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x0a1428, floor: null, grid: 0x1e4a6e, gridOpacity: 0.5,
    sky: 0xbfe3ff, ground: 0x0a1428, hemi: 0.9, sunIntensity: 0.5 });
}

function chipBig(text, color) {
  const sp = chipLabel(text, color);
  sp.scale.set(5.6, 1.4, 1);
  return sp;
}

function build() {
  const g = L.grid, cell = g.cell, ox = g.origin[0], oy = g.origin[1];
  const px = (x) => (x - ox) * S - 12, pz = (y) => (y - oy) * S - 5;
  wx0 = px(ox); wx1 = px(ox + g.cols * cell); wz0 = pz(oy); wz1 = pz(oy + g.rows * cell);
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  layers.boxes = new THREE.Group();
  layers.voxels = new THREE.Group();
  layers.journey = new THREE.Group();
  layers.wp = new THREE.Group();
  for (const grp of Object.values(layers)) scene.add(grp);

  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const mat = new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.1 });
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.06, (y1 - y0) * S), mat);
    box.position.set(px((x0 + x1) / 2), 0.03, pz((y0 + y1) / 2));
    layers.boxes.add(box);
    zoneMats.push(mat);
    const em = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9 });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), em);
    edges.position.copy(box.position);
    layers.boxes.add(edges);
    edgeMats.push(em);
    const sp = chipBig(z.name, "#7dd3fc");
    sp.position.set(px((x0 + x1) / 2), 3.4, pz((y0 + y1) / 2));
    sp.userData.title = z.name;
    layers.boxes.add(sp);
  }
  for (const o of L.obstacles) {
    const [x0, y0, x1, y1] = o.bbox;
    const m = makeMachine(scene, px((x0 + x1) / 2), pz((y0 + y1) / 2), machineTypeFor(o.label), 1.1);
    m.userData.label = o.label;
    layers.boxes.add(m);
    machineGroups.push(m);
  }
  for (const [c, r] of L.blocked) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(cell * S * 0.8, 0.7, cell * S * 0.8),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.4, transparent: true, opacity: 0.6 }));
    v.position.set(px(ox + (c + 0.5) * cell), 0.35, pz(oy + (r + 0.5) * cell));
    v.userData.cell = [c, r];
    v.userData.idx = voxels.length;
    layers.voxels.add(v);
    voxels.push(v);
  }
  for (const [name, p] of Object.entries(L.waypoints)) {
    const mk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x0f3d3a }));
    mk.position.set(px(p[0]), 0.15, pz(p[1]));
    mk.userData.wp = name;
    layers.wp.add(mk);
    wpMarks.push(mk);
    const sp = chipBig(name, "#5eead4");
    sp.position.set(px(p[0]), 3.2, pz(p[1]) + 3.2);
    sp.userData.title = name;
    layers.wp.add(sp);
  }
  pathPts = [];
  for (let i = 0; i < L.journey.length - 1; i++) {
    const seg = bfs(L.waypoints[L.journey[i]], L.waypoints[L.journey[i + 1]]);
    for (const [c, r] of seg) pathPts.push(new THREE.Vector3(px(ox + (c + 0.5) * cell), 0.1, pz(oy + (r + 0.5) * cell)));
  }
  if (pathPts.length > 1) {
    journeyPts = pathPts.map((p, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.55),
        new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x22d3ee, emissiveIntensity: 0.5 }));
      m.position.copy(p).setY(0.12);
      m.userData.idx = i;
      m.visible = false;
      layers.journey.add(m);
      return m;
    });
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 6; i < pathPts.length - 1; i += 6) {
      const dir = pathPts[i + 1].clone().sub(pathPts[i]).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 10),
        new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x0f3d3a }));
      cone.quaternion.setFromUnitVectors(up, dir);
      cone.position.copy(pathPts[i]).setY(0.45);
      cone.userData.revealAt = i;
      cone.visible = false;
      layers.journey.add(cone);
      arrows.push(cone);
    }
  }
  agv = new THREE.Group();
  const abody = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  abody.position.y = 0.45;
  const amast = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
  amast.position.set(-0.6, 1.4, 0);
  agv.add(abody, amast);
  agv.position.copy(pathPts[0] || new THREE.Vector3());
  layers.journey.add(agv);
  scanDot = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.9 }));
  layers.journey.add(scanDot);
  trailLine = new THREE.Line(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.7 }));
  trailLine.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
  layers.journey.add(trailLine);
  scanLine = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, wz1 - wz0),
    new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.8, transparent: true, opacity: 0.5 }));
  scanLine.position.y = 1.5;
  scanLine.visible = false;
  layers.boxes.add(scanLine);

  // F2 比例参照：人形 + 比例尺 + 坐标轴 + 车间尺寸
  const cnc = L.zones.find((z) => z.name === "CNC加工");
  if (cnc) {
    const hx = px((cnc.rect[0] + cnc.rect[2]) / 2) + 4, hz = pz((cnc.rect[1] + cnc.rect[3]) / 2) + 3;
    const hum = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 12), bodyMat);
    body.position.y = 0.6;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), bodyMat);
    head.position.y = 1.5;
    hum.add(body, head);
    hum.position.set(hx, 0, hz);
    layers.boxes.add(hum);
    const hl = chipBig("人 1.7m", "#e2e8f0");
    hl.position.set(hx, 2.4, hz);
    layers.boxes.add(hl);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
  bar.position.set(wx0 + 4, 0.05, wz1 - 2);
  layers.boxes.add(bar);
  const bl = chipBig("5 m", "#e2e8f0");
  bl.position.set(wx0 + 4, 1.4, wz1 - 2);
  layers.boxes.add(bl);
  const axes = new THREE.AxesHelper(6);
  axes.position.set(wx0 + 2, 0.05, wz0 + 2);
  layers.boxes.add(axes);
  const nl = chipBig("N ↑", "#7dd3fc");
  nl.position.set(wx0 + 2, 2.0, wz0 + 2);
  layers.boxes.add(nl);
  const dim = chipBig(`车间栅格 ${g.cols}×${g.rows}`, "#7dd3fc");
  dim.position.set((wx0 + wx1) / 2, 3.4, wz0 - 3);
  layers.boxes.add(dim);
  applyStage();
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

const DIM = {
  1: { zone: 0.10, edge: 0.9, mach: 0.95, vox: 0.0 },
  2: { zone: 0.06, edge: 0.7, mach: 0.5, vox: 0.0 },
  3: { zone: 0.04, edge: 0.35, mach: 0.3, vox: 0.6 },
  4: { zone: 0.08, edge: 0.6, mach: 0.9, vox: 0.35 },
};

function applyStage() {
  layers.boxes.visible = stage <= 2 || stage === 4;
  layers.voxels.visible = stage >= 3;
  layers.wp.visible = stage === 4;
  layers.journey.visible = stage === 4;
  reveal3 = 0; reveal4 = 0; scanX = wx0;
  const d = DIM[stage];
  for (const m of zoneMats) m.opacity = d.zone;
  for (const m of edgeMats) m.opacity = d.edge;
  for (const grp of machineGroups) grp.traverse((o) => {
    if (o.isMesh) { o.material.transparent = true; o.material.opacity = d.mach; }
  });
  for (const v of voxels) v.material.opacity = Math.max(d.vox, 0.001);
  scanLine.visible = stage === 2;
  const t = $("stage-title"), body = $("stage-body");
  const titles = { 1: "阶段 1 · DXF 源", 2: "阶段 2 · CSV 提取", 3: "阶段 3 · 栅格化", 4: "阶段 4 · waypoints/journey" };
  $("vp-title").textContent = titles[stage];
  t.textContent = titles[stage];
  if (stage === 1) {
    body.innerHTML = `<p class="muted">workshop.dxf 闭合轮廓 ${Q.closedPolylines}、开放 ${Q.openPolylines}、闭合率 ${Q.closedRatio}；3D 中彩框=分区、灰实体=设备。</p>`;
  } else if (stage === 2) {
    const rows = CSV.trim().split(/\r?\n/).map((l) => l.split(","));
    body.innerHTML = `<div class="tbl"><table><tr>${rows[0].map((h) => `<th>${h}</th>`).join("")}</tr>` +
      rows.slice(1, 12).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") +
      "</table></div><p class='muted'>共 " + (rows.length - 1) + " 条轮廓记录（前 11 行）；青色扫描线=逐条提取动画</p>";
  } else if (stage === 3) {
    body.innerHTML = `<p class="muted">栅格 ${L.grid.cols}×${L.grid.rows}、cell=${L.grid.cell}mm；红色体素=blocked ${L.blocked.length} 单元，逐格浮现动画（点击体素查归属）。</p>`;
  } else {
    body.innerHTML = `<p class="muted">waypoints ${Object.keys(L.waypoints).length} 个；journey 箭头逐段画出：${L.journey.join(" → ")}；点"运行 AGV"看回放。</p>`;
  }
}
function setStageUI(n) {
  stage = n;
  document.querySelectorAll(".stg").forEach((b) => b.classList.toggle("active", b.dataset.s === String(n)));
  applyStage();
}

function cellInfo(c, r) {
  const g = L.grid, cell = g.cell;
  const x = g.origin[0] + (c + 0.5) * cell, y = g.origin[1] + (r + 0.5) * cell;
  const zone = L.zones.find((z) => x >= z.rect[0] && x <= z.rect[2] && y >= z.rect[1] && y <= z.rect[3]);
  const obs = L.obstacles.find((o) => x >= o.bbox[0] && x <= o.bbox[2] && y >= o.bbox[1] && y <= o.bbox[3]);
  const wp = Object.entries(L.waypoints).map(([n, p]) => [n, Math.hypot(p[0] - x, p[1] - y)]).sort((a, b) => a[1] - b[1])[0];
  const blocked = L.blocked.some(([bc, br]) => bc === c && br === r);
  $("cellinfo").innerHTML = `<b>(${c},${r})</b> · (${x.toFixed(1)}, ${y.toFixed(1)})mm · ${blocked ? "blocked" : "free"} · 分区 ${zone ? zone.name : "-"} · 障碍 ${obs ? obs.label : "-"} · 最近 ${wp[0]} ${wp[1].toFixed(1)}mm`;
}

function setView(name) {
  const cx = (wx0 + wx1) / 2, cz = (wz0 + wz1) / 2;
  const span = Math.max(wx1 - wx0, wz1 - wz0);
  if (name === "top") camera.position.set(cx, span * 1.15, cz + 0.01);
  else if (name === "front") camera.position.set(cx, span * 0.35, cz + span * 0.9);
  else camera.position.set(cx + span * 0.6, span * 0.5, cz + span * 0.7);
  controls.target.set(cx, 0, cz);
  controls.update();
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  if (stage === 2) {
    scanX += 10 * dt * speed;
    if (scanX > wx1) scanX = wx0;
    scanLine.position.x = scanX;
  }
  if (stage === 3) {
    reveal3 = Math.min(voxels.length, reveal3 + 30 * dt * speed);
    for (const v of voxels) {
      const on = v.userData.idx < reveal3;
      v.visible = on;
      v.scale.y = on ? Math.min(1, Math.max(0.05, (reveal3 - v.userData.idx) / 5)) : 0.05;
    }
  }
  if (stage === 4 && journeyPts.length) {
    reveal4 = Math.min(pathPts.length, reveal4 + 20 * dt * speed);
    for (const m of journeyPts) m.visible = m.userData.idx < reveal4;
    for (const a of arrows) a.visible = reveal4 > a.userData.revealAt + 2;
  }
  if (running && pathPts.length) {
    pathIdx = (pathIdx + 0.35 * speed) % pathPts.length;
    const i = Math.floor(pathIdx);
    agv.position.lerp(pathPts[i], 0.6);
    $("tick").textContent = "path idx " + i + "/" + pathPts.length;
    trailPts.push(agv.position.clone());
    if (trailPts.length > 60) trailPts.shift();
    const attr = trailLine.geometry.getAttribute("position");
    for (let k = 0; k < 60; k++) {
      const p = trailPts[Math.min(k, trailPts.length - 1)] || agv.position;
      attr.setXYZ(k, p.x, p.y, p.z);
    }
    attr.needsUpdate = true;
    trailLine.geometry.setDrawRange(0, trailPts.length);
  }
  if (scanDot && pathPts.length) {
    scanT += 0.02 * speed;
    scanDot.position.copy(pathPts[Math.floor(scanT) % pathPts.length]).setY(0.5);
  }
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
window.addEventListener("DOMContentLoaded", () => {
  init();
  document.querySelectorAll(".stg").forEach((b) => b.addEventListener("click", () => setStageUI(+b.dataset.s)));
  $("run").addEventListener("click", (e) => {
    running = !running;
    e.target.textContent = running ? "停止 AGV" : "运行 AGV";
  });
  $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
  $("view-top").addEventListener("click", () => setView("top"));
  $("view-iso").addEventListener("click", () => setView("iso"));
  $("view-front").addEventListener("click", () => setView("front"));
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/quality_report.json").then((r) => r.json()),
    fetch("Output_Data/workshop.csv").then((r) => r.text())])
    .then(([l, q, csv]) => {
      L = l; Q = q; CSV = csv;
      build();
      setView("top");
      applyStage();
      $("contract").innerHTML = `<table><tr><th>项</th><th>值</th></tr>` +
        [["grid", `${L.grid.cols}×${L.grid.rows}`], ["cell", L.grid.cell + "mm"],
         ["blocked", L.blocked.length], ["zones", L.zones.length],
         ["waypoints", Object.keys(L.waypoints).length], ["closedRatio", Q.closedRatio]]
          .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") + "</table>";
      const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
      const interact = () => [...layers.voxels.children, ...layers.boxes.children, ...layers.wp.children];
      const pick = (e) => {
        mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        ray.setFromCamera(mouse, camera);
        return ray.intersectObjects(interact(), true);
      };
      renderer.domElement.addEventListener("pointermove", (e) => {
        const hits = pick(e);
        const tip = $("tooltip");
        if (!hits.length) { tip.style.display = "none"; renderer.domElement.style.cursor = "default"; return; }
        let cur = hits[0].object;
        while (cur && !cur.userData.title && !cur.userData.label && !cur.userData.cell && !cur.userData.wp && cur.parent && cur.parent !== scene) cur = cur.parent;
        renderer.domElement.style.cursor = "pointer";
        let text = "";
        if (cur.userData.title) text = cur.userData.title;
        else if (cur.userData.label) text = cur.userData.label + " · 设备实体";
        else if (cur.userData.cell) text = `(${cur.userData.cell[0]},${cur.userData.cell[1]}) 体素`;
        else if (cur.userData.wp) text = cur.userData.wp;
        else {
          const pt = hits[0].point, g = L.grid;
          const c = Math.floor((pt.x + 12) / S / g.cell), r = Math.floor((pt.z + 5) / S / g.cell);
          text = `地面 (${c},${r})`;
        }
        tip.textContent = text;
        tip.style.display = "block";
        tip.style.left = (e.clientX + 14) + "px";
        tip.style.top = (e.clientY + 14) + "px";
      });
      renderer.domElement.addEventListener("click", (e) => {
        const hits = pick(e);
        if (!hits.length) return;
        let cur = hits[0].object;
        while (cur && !cur.userData.pkg && !cur.userData.title && cur.parent && cur.parent !== scene) cur = cur.parent;
        if (cur && (cur.userData.pkg || cur.userData.title)) {
          openCadPopup(cur.userData.title || "CAD 图纸", cur.userData.pkg);
          return;
        }
        let obj = hits[0].object;
        while (obj && !obj.userData.cell && !obj.userData.wp && obj.parent) obj = obj.parent;
        if (obj.userData.cell) cellInfo(obj.userData.cell[0], obj.userData.cell[1]);
        else if (obj.userData.wp) $("cellinfo").innerHTML = `<b>waypoint ${obj.userData.wp}</b>`;
        else {
          const pt = hits[0].point, g = L.grid;
          const x = g.origin[0] + (pt.x + 12) / S;
          const y = g.origin[1] + (pt.z + 5) / S;
          const c = Math.floor((x - g.origin[0]) / g.cell);
          const r = Math.floor((y - g.origin[1]) / g.cell);
          if (c >= 0 && r >= 0 && c < g.cols && r < g.rows) cellInfo(c, r);
        }
      });
      createTour([
        { title: "① 车间平面图（DXF 图纸）", caption: "这是车间的 CAD 图纸——一切数据的起点。彩框是功能分区，灰实体是设备与障碍。", action: () => setStageUI(1) },
        { title: "② 把图纸变成表格（CSV）", caption: "青色扫描线扫过车间=逐条提取轮廓成表格（CSV），计算机才能算。", action: () => setStageUI(2) },
        { title: "③ 把表格变成栅格（热力图）", caption: "车间被切成小方格逐格浮现：红色格子=设备/障碍占着，AGV 不能走。", action: () => setStageUI(3) },
        { title: "④ 定义巡线路线（waypoints）", caption: "六个打卡点+箭头逐段画出 journey：取料→上料→加工→合装→入库→充电。", action: () => setStageUI(4) },
        { title: "⑤ 让 AGV 跑一遍", caption: "看 AGV 沿避开障碍的最优路线走完六个打卡点——这就是「决策路径」。", action: () => { if (!running) $("run").click(); } },
      ], { accent: "#22d3ee", border: "#155e75" });
      const hm = location.hash.match(/s(\d)/);
      if (hm) setStageUI(+hm[1]);
      if (location.hash.includes("full")) { reveal3 = voxels.length; reveal4 = pathPts.length; }
      animate();
    });
});