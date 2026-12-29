/* G2 数据管道 3D 透视 v2：体素栅格 + 四阶段图层 + 单元格归属 + AGV 回放 */
const S = 0.02;
let L = null, Q = null, CSV = null, running = false, speed = 1;
let stage = 4, agv = null, pathPts = [], pathIdx = 0, scanDot = null, scanT = 0;
const layers = { boxes: null, voxels: null, journey: null, wp: null };
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
const W = (x, y) => [(x - 0) * S, (y - 0) * S]; // 原点偏移在 build 时统一减

function init() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x0a1428, floor: null, grid: 0x1e4a6e, gridOpacity: 0.5,
    sky: 0xbfe3ff, ground: 0x0a1428, hemi: 0.9, sunIntensity: 0.5 });
  camera.position.set(0, 30, 26);
  controls.target.set(0, 0, 0);
  controls.update();
}

function labelSprite(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(14,22,34,0.85)"; ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = color; ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(4.2, 1.05, 1);
  return sp;
}

function build() {
  const g = L.grid, cell = g.cell, ox = g.origin[0], oy = g.origin[1];
  const px = (x) => (x - ox) * S - 12, pz = (y) => (y - oy) * S - 5;
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  layers.boxes = new THREE.Group();
  layers.voxels = new THREE.Group();
  layers.journey = new THREE.Group();
  layers.wp = new THREE.Group();
  for (const grp of Object.values(layers)) scene.add(grp);

  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.06, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.1 }));
    box.position.set(px((x0 + x1) / 2), 0.03, pz((y0 + y1) / 2));
    layers.boxes.add(box);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: 0x22d3ee }));
    edges.position.copy(box.position);
    layers.boxes.add(edges);
    const sp = chipLabel(z.name, "#7dd3fc");
    sp.position.set(px((x0 + x1) / 2), 2.2, pz((y0 + y1) / 2));
    sp.userData.title = z.name;
    layers.boxes.add(sp);
  }
  for (const o of L.obstacles) {
    const [x0, y0, x1, y1] = o.bbox;
    const wf = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 1.4, (y1 - y0) * S),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.6 }));
    wf.position.set(px((x0 + x1) / 2), 0.7, pz((y0 + y1) / 2));
    wf.userData.cell = null;
    layers.boxes.add(wf);
  }
  for (const [c, r] of L.blocked) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(cell * S * 0.8, 0.7, cell * S * 0.8),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x7f1d1d, emissiveIntensity: 0.4, transparent: true, opacity: 0.6 }));
    v.position.set(px(ox + (c + 0.5) * cell), 0.35, pz(oy + (r + 0.5) * cell));
    v.userData.cell = [c, r];
    layers.voxels.add(v);
  }
  for (const [name, p] of Object.entries(L.waypoints)) {
    const mk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x0f3d3a }));
    mk.position.set(px(p[0]), 0.15, pz(p[1]));
    mk.userData.wp = name;
    layers.wp.add(mk);
    const sp = chipLabel(name, "#5eead4");
    sp.position.set(px(p[0]), 2.0, pz(p[1]));
    sp.userData.title = name;
    layers.wp.add(sp);
  }
  pathPts = [];
  for (let i = 0; i < L.journey.length - 1; i++) {
    const seg = bfs(L.waypoints[L.journey[i]], L.waypoints[L.journey[i + 1]]);
    for (const [c, r] of seg) pathPts.push(new THREE.Vector3(px(ox + (c + 0.5) * cell), 0.1, pz(oy + (r + 0.5) * cell)));
  }
  if (pathPts.length > 1) {
    layers.journey.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pathPts),
      new THREE.LineBasicMaterial({ color: 0x5eead4 })));
  }
  agv = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  agv.position.copy(pathPts[0] || new THREE.Vector3());
  agv.position.y = 0.45;
  layers.journey.add(agv);
  scanDot = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.9 }));
  layers.journey.add(scanDot);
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

function applyStage() {
  layers.boxes.visible = stage <= 2 || stage === 4;
  layers.voxels.visible = stage >= 3;
  layers.wp.visible = stage === 4;
  layers.journey.visible = stage === 4;
  const t = $("stage-title");
  const body = $("stage-body");
  if (stage === 1) {
    t.textContent = "阶段 1 · DXF 源";
    body.innerHTML = `<p class="muted">workshop.dxf 闭合轮廓 ${Q.closedPolylines}、开放 ${Q.openPolylines}、闭合率 ${Q.closedRatio}；3D 中彩框=分区、灰块=设备/障碍实体。</p>`;
  } else if (stage === 2) {
    t.textContent = "阶段 2 · CSV 提取";
    const rows = CSV.trim().split(/\r?\n/).map((l) => l.split(","));
    body.innerHTML = `<div class="tbl"><table><tr>${rows[0].map((h) => `<th>${h}</th>`).join("")}</tr>` +
      rows.slice(1, 12).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") +
      "</table></div><p class='muted'>共 " + (rows.length - 1) + " 条轮廓记录（前 11 行）</p>";
  } else if (stage === 3) {
    t.textContent = "阶段 3 · 栅格化";
    body.innerHTML = `<p class="muted">栅格 ${L.grid.cols}×${L.grid.rows}、cell=${L.grid.cell}mm；红色体素=blocked ${L.blocked.length} 单元（点击体素查归属）。</p>`;
  } else {
    t.textContent = "阶段 4 · waypoints/journey";
    body.innerHTML = `<p class="muted">waypoints ${Object.keys(L.waypoints).length} 个；journey：${L.journey.join(" → ")}；点"运行 AGV"看决策路径回放。</p>`;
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

function animate() {
  requestAnimationFrame(animate);
  if (running && pathPts.length) {
    pathIdx = (pathIdx + 0.35 * speed) % pathPts.length;
    const i = Math.floor(pathIdx);
    agv.position.lerp(pathPts[i], 0.6);
    $("tick").textContent = "path idx " + i + "/" + pathPts.length;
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
  document.querySelectorAll(".stg").forEach((b) => b.addEventListener("click", () => {
    stage = +b.dataset.s;
    document.querySelectorAll(".stg").forEach((x) => x.classList.toggle("active", x === b));
    applyStage();
  }));
  $("run").addEventListener("click", (e) => {
    running = !running;
    e.target.textContent = running ? "停止 AGV" : "运行 AGV";
  });
  $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/quality_report.json").then((r) => r.json()),
    fetch("Output_Data/workshop.csv").then((r) => r.text())])
    .then(([l, q, csv]) => {
      L = l; Q = q; CSV = csv;
      build();
      applyStage();
      $("contract").innerHTML = `<table><tr><th>项</th><th>值</th></tr>` +
        [["grid", `${L.grid.cols}×${L.grid.rows}`], ["cell", L.grid.cell + "mm"],
         ["blocked", L.blocked.length], ["zones", L.zones.length],
         ["waypoints", Object.keys(L.waypoints).length], ["closedRatio", Q.closedRatio]]
          .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") + "</table>";
      const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
      renderer.domElement.addEventListener("click", (e) => {
        mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        ray.setFromCamera(mouse, camera);
        const hits = ray.intersectObjects([...layers.voxels.children, ...layers.boxes.children, ...layers.wp.children], true);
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
          const pt = hits[0].point;
          const g = L.grid;
          const x = g.origin[0] + (pt.x + 12) / S;
          const y = g.origin[1] + (pt.z + 5) / S;
          const c = Math.floor((x - g.origin[0]) / g.cell);
          const r = Math.floor((y - g.origin[1]) / g.cell);
          if (c >= 0 && r >= 0 && c < g.cols && r < g.rows) cellInfo(c, r);
        }
      });
      createTour([
        { title: "① 车间平面图（DXF 图纸）", caption: "这是车间的 CAD 图纸——一切数据的起点。彩框是功能分区，灰块是设备与障碍。", action: () => setStageUI(1) },
        { title: "② 把图纸变成表格（CSV）", caption: "用脚本把图纸里的坐标和轮廓提取成表格（CSV），计算机才能算。", action: () => setStageUI(2) },
        { title: "③ 把表格变成栅格（热力图）", caption: "车间被切成小方格：红色格子=设备/障碍占着，AGV 不能走——这是找路的基础。", action: () => setStageUI(3) },
        { title: "④ 定义巡线路线（waypoints）", caption: "六个打卡点：取料→上料→加工→合装→入库→充电，按这个顺序执行。", action: () => setStageUI(4) },
        { title: "⑤ 让 AGV 跑一遍", caption: "看 AGV 沿避开障碍的最优路线走完六个打卡点——这就是「决策路径」。", action: () => { if (!running) $("run").click(); } },
      ], { accent: "#22d3ee", border: "#155e75" });
      animate();
    });
});