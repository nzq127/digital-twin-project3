/* G3 A* 排产决策 3D：机床站回放 + 故障注入重排 + 甘特联动 */
const S = 0.02;
const TASKS = [
  ["hob_gear", "齿轮滚齿", "滚齿机", 4.0, []],
  ["turn_shaft_in", "输入轴车削铣键槽", "CNC", 3.0, []],
  ["turn_shaft_out", "输出轴车削铣键槽", "CNC", 3.0, []],
  ["mill_housing", "箱体铣削镗孔", "CNC", 5.0, []],
  ["qc_gear", "齿轮质检", "质检台", 1.0, ["hob_gear"]],
  ["qc_shaft", "轴质检", "质检台", 1.5, ["turn_shaft_in", "turn_shaft_out"]],
  ["qc_housing", "箱体质检", "质检台", 1.5, ["mill_housing"]],
  ["receive", "紧固件标准件领料", "领料台", 0.5, []],
  ["assemble", "合装含紧固件", "装配台", 4.0, ["qc_gear", "qc_shaft", "qc_housing", "receive"]],
  ["store", "成品入库", "成品库", 1.0, ["assemble"]],
  ["charge", "AGV充电", "充电桩", 0.5, ["store"]],
];
const MACHINES = [...new Set(TASKS.map((t) => t[2]))];
const TIDX = Object.fromEntries(TASKS.map((t, i) => [t[0], i]));
const STATION_POS = {
  滚齿机: [-80, 100], CNC: [0, 100], 质检台: [0, -100], 领料台: [-300, 100],
  装配台: [300, 100], 成品库: [580, 100], 充电桩: [810, 60],
};
let L = null, BASE = null, steps = [], makespan = 0, expanded = 0;
let simT = 0, playing = false, speed = 1, fault = null;
const stations = {}, $ = (id) => document.getElementById(id);
const g3chips = [];
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
let agv = null;

function astarJS(down) {
  const goal = new Set(TASKS.map((t) => t[0]));
  const n = TASKS.length;
  const h = (done, free) => {
    let lb = 0;
    for (let mi = 0; mi < MACHINES.length; mi++) {
      let load = free[mi];
      for (const t of TASKS) if (!done.has(t[0]) && t[2] === MACHINES[mi]) load += t[3];
      lb = Math.max(lb, load);
    }
    let chain = 0;
    for (const c of ["assemble", "store", "charge"]) if (!done.has(c)) chain += TASKS[TIDX[c]][3];
    return Math.max(lb, chain);
  };
  const start = [new Set(), new Array(MACHINES.length).fill(0), new Array(n).fill(0)];
  const key = (st) => [...st[0]].sort().join("|") + "|" + st[1].map((x) => x.toFixed(2)).join(",") + "|" + st[2].map((x) => x.toFixed(2)).join(",");
  const best = new Map([[key(start), 0]]);
  const heap = [[h(start[0], start[1]), 0, start, []]];
  let exp = 0;
  while (heap.length) {
    heap.sort((a, b) => a[0] - b[0]);
    const [, g, st, path] = heap.shift();
    if (st[0].size === goal.size) return { steps: path, makespan: g, expanded: exp };
    if ((best.get(key(st)) ?? 1e18) < g - 1e-9) continue;
    exp++;
    for (let ti = 0; ti < TASKS.length; ti++) {
      const [tid, name, machine, dur, prec] = TASKS[ti];
      if (st[0].has(tid)) continue;
      if (!prec.every((p) => st[0].has(p))) continue;
      const mi = MACHINES.indexOf(machine);
      let startT = Math.max(st[1][mi], ...prec.map((p) => st[2][TIDX[p]]), 0);
      if (down && down.machine === machine) startT = Math.max(startT, down.until);
      const endT = startT + dur;
      const nf = st[1].slice(); nf[mi] = endT;
      const ne = st[2].slice(); ne[ti] = endT;
      const nd = new Set(st[0]); nd.add(tid);
      const ng = Math.max(...nf);
      const ns = [nd, nf, ne];
      if ((best.get(key(ns)) ?? 1e18) <= ng + 1e-9) continue;
      best.set(key(ns), ng);
      heap.push([ng + h(nd, nf), ng, ns, path.concat([{ id: tid, name, machine, dur, start: +startT.toFixed(2), end: +endT.toFixed(2) }])]);
    }
  }
  return null;
}

function init3d() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x05070c, floor: 0x14181f, grid: 0x1f2937, gridOpacity: 0.25,
    sky: 0x94a3b8, ground: 0x05070c, hemi: 0.5, sunIntensity: 0.6 });
  camera.position.set(20, 20, 34);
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
function build3d() {
  const g = L.grid, ox = g.origin[0], oy = g.origin[1];
  const px = (x) => (x - ox) * S - 12, pz = (y) => (y - oy) * S - 5;
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.08, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.08 }));
    box.position.set(px((x0 + x1) / 2), 0.04, pz((y0 + y1) / 2));
    scene.add(box);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: zc[z.name] }));
    edges.position.copy(box.position);
    scene.add(edges);
  }
  for (const m of MACHINES) {
    const [x, y] = STATION_POS[m];
    const grp = makeMachine(scene, px(x), pz(y), machineTypeFor(m));
    stations[m] = grp;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 }));
    lamp.position.set(px(x), 2.6, pz(y));
    scene.add(lamp);
    const sp = chipLabel(m, "#fbbf24");
    sp.position.set(px(x) + 1.4, 2.2, pz(y) + 1.4);
    sp.userData.pkg = PKG_GEARBOX;
    sp.userData.title = m;
    g3chips.push(sp);
    scene.add(sp);
  }
  agv = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  agv.position.set(px(-300), 0.45, pz(100));
  scene.add(agv);
}
function stationPos(m) {
  const g = L.grid;
  const [x, y] = STATION_POS[m];
  return new THREE.Vector3((x - g.origin[0]) * S - 12, 0.45, (y - g.origin[1]) * S - 5);
}
function setStationState(m, color, emissive) {
  if (!stations[m]) return;
  stations[m].traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.5, emissive });
  });
}

function renderCmp() {
  const base = astarJS(null);
  $("cmp").innerHTML = `<table><tr><th>方案</th><th>makespan</th><th>展开状态</th></tr>` +
    `<tr><td>基线（固定工序序串行）</td><td>${BASE.baselineMakespan}h</td><td>-</td></tr>` +
    `<tr><td>A* 最优</td><td>${base.makespan.toFixed(2)}h</td><td>${base.expanded}</td></tr>` +
    (fault ? `<tr><td>A* + 故障(${fault.machine} 停机至 ${fault.until}h)</td><td>${faultRes.makespan.toFixed(2)}h</td><td>${faultRes.expanded}</td></tr>` : "") +
    "</table>" + (fault ? `<p class="alarm" style="color:var(--err)">故障注入：${fault.machine} 重排后 makespan ${faultRes.makespan.toFixed(2)}h</p>` : "");
}
let faultRes = null;

function renderSteps() {
  $("steps").innerHTML = steps.map((s, i) => {
    const act = simT >= s.start && simT < s.end;
    const done = simT >= s.end;
    return `<div class="${act ? "act" : ""}">${done ? "✓" : act ? "▶" : "·"} ${s.name}（${s.machine}）${s.start}→${s.end}h</div>`;
  }).join("");
}
function renderGantt() {
  const span = makespan || 1;
  $("gantt").innerHTML = MACHINES.map((m) =>
    `<div class="gantt-row"><div class="m">${m}</div><div class="gantt-track">` +
    steps.filter((s) => s.machine === m).map((s) => {
      const cls = simT >= s.end ? "done" : simT >= s.start ? "act" : "";
      return `<div class="gantt-bar ${cls}" style="left:${(s.start / span) * 100}%;width:${Math.max(((s.end - s.start) / span) * 100, 3)}%" title="${s.name}">${s.name}</div>`;
    }).join("") + "</div></div>").join("");
}

function tick() {
  if (!playing) return;
  simT += 0.08 * speed;
  const cur = steps.find((s) => simT >= s.start && simT < s.end);
  for (const m of MACHINES) setStationState(m, fault && fault.machine === m ? 0xb91c1c : 0x8494a8, fault && fault.machine === m ? 0x7a1216 : 0x000000);
  if (cur) {
    setStationState(cur.machine, 0xfbbf24, 0x6b4a00);
    agv.position.lerp(stationPos(cur.machine), 0.15);
  }
  renderSteps(); renderGantt();
  if (simT > makespan) playing = false;
}

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene, camera); }

window.addEventListener("DOMContentLoaded", () => {
  init3d();
  $("fdm").innerHTML = MACHINES.map((m) => `<option>${m}</option>`).join("");
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/schedule_result.json").then((r) => r.json())])
    .then(([l, s]) => {
      L = l; BASE = s;
      steps = s.steps; makespan = s.makespan; expanded = s.expandedStates;
      build3d();
      renderCmp(); renderSteps(); renderGantt();
      $("play").addEventListener("click", (e) => {
        playing = !playing;
        e.target.textContent = playing ? "暂停回放" : "回放排产";
      });
      $("reset").addEventListener("click", () => {
        playing = false; simT = 0; fault = null; faultRes = null;
        steps = BASE.steps; makespan = BASE.makespan;
        $("play").textContent = "回放排产";
        renderCmp(); renderSteps(); renderGantt();
      });
      $("fault").addEventListener("click", () => {
        const m = $("fdm").value;
        fault = { machine: m, until: 6 };
        faultRes = astarJS(fault);
        if (faultRes) { steps = faultRes.steps; makespan = faultRes.makespan; }
        setStationState(m, 0xb91c1c, 0x7a1216);
        renderCmp(); renderSteps(); renderGantt();
      });
      $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
      createTour([
        { title: "① 基线：按顺序干要 25 小时", caption: "11 道工序严格排队串行 = 25 小时，这是「不优化」的对照基线。", action: () => {} },
        { title: "② A* 搜索：只要 18 小时", caption: "A* 让不同机床并行、工序交错，压到 18 小时（快 28%）。右边对比表就是证据。", action: () => {} },
        { title: "③ 回放排产过程", caption: "机床站依次点亮、AGV 走到当前加工站——看排产「怎么跑」。", action: () => { if (!playing) $("play").click(); } },
        { title: "④ 注入故障：机床坏了怎么办", caption: "选 CNC 点「注入故障」：A* 重新搜索，makespan 变长但仍是故障下最优。", action: () => { $("fdm").value = "CNC"; $("fault").click(); } },
        { title: "⑤ 看三栏对比", caption: "基线 / A* / A*+故障 三列 makespan 对比——优化有效性的证据。", action: () => {} },
      ], { accent: "#fbbf24", border: "#b45309" });
      const ray3 = new THREE.Raycaster(), m3 = new THREE.Vector2();
      renderer.domElement.addEventListener("click", (e) => {
        m3.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        ray3.setFromCamera(m3, camera);
        const hits = ray3.intersectObjects(g3chips, false);
        if (hits.length) openCadPopup(hits[0].object.userData.title, hits[0].object.userData.pkg);
      });
      setInterval(tick, 100);
      animate();
    });
});