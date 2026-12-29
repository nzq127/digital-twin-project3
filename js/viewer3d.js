/* 项目三 · 工艺流程 3D 展示页：车间布局 + 齿轮箱装配模型 + AGV 决策路径 + 设备告警 */
const S = 0.02; // mm → 场景单位
let running = false, speed = 1, ticks = 0, sensorsOn = true;
let LAYOUT = null, devices = [], agvMesh = null, pathPts = [], pathIdx = 0;
let gearL = null, gearR = null;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);

function initScene() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.getElementById("cv").appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const dir = new THREE.DirectionalLight(0xffffff, 0.8);
  dir.position.set(30, 60, 40);
  scene.add(dir);
  const grid = new THREE.GridHelper(160, 80, 0x2a3648, 0x1c2634);
  scene.add(grid);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 120),
    new THREE.MeshStandardMaterial({ color: 0x171c24 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  resetCam();
}
function resetCam() {
  camera.position.set(18, 16, 26);
  controls.target.set(0, 1, 0);
  controls.update();
}
function labelSprite(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(14,22,34,0.85)";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = color; ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(4.2, 1.05, 1);
  return sp;
}
function zoneColor(name) {
  return { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 }[name] || 0x64748b;
}

function buildWorld() {
  const g = LAYOUT.grid, cell = g.cell;
  const ox = g.origin[0], oy = g.origin[1];
  const toWorld = (x, y) => new THREE.Vector3((x - ox) * S - 10, 0, (y - oy) * S - 4);
  for (const z of LAYOUT.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const w = (x1 - x0) * S, d = (y1 - y0) * S;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d),
      new THREE.MeshStandardMaterial({ color: zoneColor(z.name), transparent: true, opacity: 0.28 }));
    const c = toWorld((x0 + x1) / 2, (y0 + y1) / 2);
    box.position.set(c.x, 0.15, c.z);
    scene.add(box);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: zoneColor(z.name) }));
    edges.position.copy(box.position);
    scene.add(edges);
    const sp = labelSprite(z.name, "#" + zoneColor(z.name).toString(16).padStart(6, "0"));
    sp.position.set(c.x, 3.2, c.z);
    scene.add(sp);
  }
  for (const o of LAYOUT.obstacles) {
    if (!o.label) continue;
    const [x0, y0, x1, y1] = o.bbox;
    const c = toWorld((x0 + x1) / 2, (y0 + y1) / 2);
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 2.2, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.4, roughness: 0.5 }));
    box.position.set(c.x, 1.1, c.z);
    box.userData.dev = o.label;
    scene.add(box);
    devices.push({ id: o.label, pos: c.clone(), temp: 62, vib: 2.5, status: "RUNNING", mesh: box, sensor: null });
    const sp = labelSprite(o.label, "#5eead4");
    sp.position.set(c.x, 3.0, c.z);
    scene.add(sp);
  }
  const zoneDev = { RAW_BUFFER: "原料库", CMM_01: "装配区", FINISHED_CONVEYOR: "成品库", CHARGE_01: "充电桩" };
  for (const [id, zname] of Object.entries(zoneDev)) {
    const z = LAYOUT.zones.find((x) => x.name === zname);
    if (!z) continue;
    const c = toWorld((z.rect[0] + z.rect[2]) / 2, (z.rect[1] + z.rect[3]) / 2);
    const box = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 3),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b8, metalness: 0.3, roughness: 0.6 }));
    box.position.set(c.x, 0.8, c.z);
    box.userData.dev = id;
    scene.add(box);
    devices.push({ id, pos: c.clone(), temp: 60, vib: 2.4, status: "RUNNING", mesh: box, sensor: null });
    const sp = labelSprite(id, "#5eead4");
    sp.position.set(c.x, 2.6, c.z);
    scene.add(sp);
  }
  for (const d of devices) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x134e4a }));
    sp.position.copy(d.pos).setY(2.6);
    sp.userData.sensor = d.id;
    d.sensor = sp;
    scene.add(sp);
  }
  for (const [name, p] of Object.entries(LAYOUT.waypoints)) {
    const c = toWorld(p[0], p[1]);
    const mk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x5eead4, emissive: 0x0f3d3a }));
    mk.position.set(c.x, 0.12, c.z);
    scene.add(mk);
  }
  buildGearbox(toWorld(300, 0));
  buildAgv(toWorld(LAYOUT.waypoints[LAYOUT.journey[0]][0], LAYOUT.waypoints[LAYOUT.journey[0]][1]));
  buildPath();
}

function gearMesh(radius, teeth, color) {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.5, 32),
    new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.35 }));
  body.rotation.x = Math.PI / 2;
  grp.add(body);
  for (let i = 0; i < teeth; i++) {
    const a = (2 * Math.PI * i) / teeth;
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.5),
      new THREE.MeshStandardMaterial({ color }));
    t.position.set(Math.cos(a) * (radius + 0.08), Math.sin(a) * (radius + 0.08), 0);
    t.rotation.z = a;
    grp.add(t);
  }
  return grp;
}

function buildGearbox(center) {
  const grp = new THREE.Group();
  const K = 0.09; // 齿轮箱 mm → 场景
  const housing = new THREE.Mesh(new THREE.BoxGeometry(200 * K, 160 * K, 120 * K),
    new THREE.MeshStandardMaterial({ color: 0x556070, transparent: true, opacity: 0.35 }));
  grp.add(housing);
  const shaftIn = new THREE.Mesh(new THREE.CylinderGeometry(10 * K, 10 * K, 240 * K, 16),
    new THREE.MeshStandardMaterial({ color: 0xb8c4d4, metalness: 0.7 }));
  shaftIn.rotation.z = Math.PI / 2;
  shaftIn.position.y = 30 * K;
  grp.add(shaftIn);
  const shaftOut = shaftIn.clone();
  shaftOut.position.y = -30 * K;
  grp.add(shaftOut);
  gearL = gearMesh(26 * K, 24, 0xf59e0b);
  gearL.position.set(0, 30 * K, 0);
  grp.add(gearL);
  gearR = gearMesh(74 * K, 40, 0x2f81f7);
  gearR.position.set(0, -30 * K, 0);
  grp.add(gearR);
  for (const sy of [30 * K, -30 * K]) {
    for (const sx of [-80 * K, 80 * K]) {
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(30 * K, 30 * K, 12 * K, 24),
        new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.6 }));
      fl.rotation.z = Math.PI / 2;
      fl.position.set(sx, sy, 0);
      grp.add(fl);
    }
  }
  grp.position.set(center.x, 2.2, center.z);
  scene.add(grp);
  const sp = labelSprite("齿轮箱装配（项目二）", "#fbbf24");
  sp.position.set(center.x, 5.2, center.z);
  scene.add(sp);
}

function buildAgv(c) {
  agvMesh = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.3 }));
  body.position.y = 0.45;
  agvMesh.add(body);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.15, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x8494a8 }));
  tray.position.y = 0.85;
  agvMesh.add(tray);
  agvMesh.position.copy(c);
  scene.add(agvMesh);
}

function bfsPath(start, goal) {
  const g = LAYOUT.grid, cols = g.cols, rows = g.rows;
  const blocked = new Set(LAYOUT.blocked.map(([c, r]) => c + "," + r));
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
  if (!(gk in prev) && !(s.join(",") === gk)) return [];
  const path = [];
  let cur = gk;
  while (cur) { const [c, r] = cur.split(",").map(Number); path.push([c, r]); cur = prev[cur]; }
  path.reverse();
  return path;
}

function buildPath() {
  pathPts = [];
  for (let i = 0; i < LAYOUT.journey.length - 1; i++) {
    const a = LAYOUT.waypoints[LAYOUT.journey[i]];
    const b = LAYOUT.waypoints[LAYOUT.journey[i + 1]];
    const seg = bfsPath(a, b);
    for (const [c, r] of seg) {
      pathPts.push(new THREE.Vector3((c + 0.5) * LAYOUT.grid.cell * S - 10, 0.06, (r + 0.5) * LAYOUT.grid.cell * S - 4));
    }
  }
  if (pathPts.length > 1) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pathPts),
      new THREE.LineBasicMaterial({ color: 0x5eead4 }));
    scene.add(line);
  }
  pathIdx = 0;
}

function tickSim() {
  ticks += 1;
  for (const d of devices) {
    d.temp += (Math.random() - 0.5) * 0.6 + (62 - d.temp) * 0.02;
    d.vib += (Math.random() - 0.5) * 0.15 + (2.5 - d.vib) * 0.02;
    if (Math.random() < 0.004 && d.status === "RUNNING") d.temp += 18;
    if (d.temp > 80 && d.status === "RUNNING") {
      d.status = "ALARM";
      d.mesh.material = new THREE.MeshStandardMaterial({ color: 0xf85149, emissive: 0x7a1216 });
    }
  }
  if (pathPts.length && pathIdx < pathPts.length - 1) {
    pathIdx += 1;
    agvMesh.position.lerp(pathPts[pathIdx], 0.5);
  } else if (pathPts.length) {
    pathIdx = 0;
  }
  renderPanel();
  document.getElementById("tickinfo").textContent = "ticks: " + ticks;
}

function renderPanel() {
  document.getElementById("devpanel").innerHTML = devices.map((d) =>
    `<div class="dev ${d.status === "ALARM" ? "alarm" : ""}">
      <h3>${d.id} <span class="pill ${d.status === "ALARM" ? "alarm" : "run"}">${d.status}</span></h3>
      <div class="row">温度: ${d.temp.toFixed(1)} °C</div>
      <div class="row">振动: ${d.vib.toFixed(1)} mm/s</div></div>`).join("");
}

function animate() {
  requestAnimationFrame(animate);
  if (running) {
    if (gearL) gearL.rotation.z += 0.02 * speed;
    if (gearR) gearR.rotation.z -= 0.02 * speed * (24 / 40);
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
  initScene();
  fetch("Output_Data/layout.json").then((r) => r.json()).then((l) => {
    LAYOUT = l;
    buildWorld();
    renderPanel();
    animate();
  });
  document.getElementById("btn-run").addEventListener("click", (e) => {
    running = !running;
    e.target.textContent = running ? "停止" : "运行";
    e.target.classList.toggle("primary", running);
  });
  document.getElementById("btn-step").addEventListener("click", tickSim);
  document.getElementById("speed").addEventListener("change", (e) => { speed = parseFloat(e.target.value); });
  document.getElementById("btn-sensor").addEventListener("click", () => {
    sensorsOn = !sensorsOn;
    for (const d of devices) if (d.sensor) d.sensor.visible = sensorsOn;
  });
  document.getElementById("btn-cam").addEventListener("click", resetCam);
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  renderer.domElement.addEventListener("click", (e) => {
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(devices.map((d) => d.mesh));
    if (hits.length) {
      const id = hits[0].object.userData.dev;
      const d = devices.find((x) => x.id === id);
      if (d) controls.target.copy(d.pos).setY(1);
    }
  });
  setInterval(() => { if (running) tickSim(); }, 120);
});