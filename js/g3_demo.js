/* G3 A* 排产决策 3D v2：甘特可读+联动+图例+类型上色+故障反馈+时钟+对比条
   G1 甘特时间轴/游标/故障窗 G2 3D联动+AGV路径线 G3 图例 G4 铭牌加大+机床类型色
   G5 地面+比例参照 G6 故障反馈 G7 回放自动滚动+进度 G8 视口时钟 G9 对比条 G10 视图按钮 */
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
const MACH_COLOR = { 滚齿机: 0xfacc15, CNC: 0xf59e0b, 质检台: 0x38bdf8, 领料台: 0x60a5fa, 装配台: 0x34d399, 成品库: 0xa78bfa, 充电桩: 0xef4444 };
let L = null, BASE = null, steps = [], makespan = 0, expanded = 0;
let simT = 0, playing = false, speed = 1, fault = null, faultRes = null;
const stations = {}, $ = (id) => document.getElementById(id);
const g3chips = [];
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);
let agv = null, agvLine = null, curMachine = null;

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
  makeEnvironment(scene, { bg: 0x0a0f16, floor: 0x1a2129, grid: 0x2a3648, gridOpacity: 0.4,
    sky: 0xb8c4d4, ground: 0x0a0f16, hemi: 0.7, sunIntensity: 0.7 });
}
function setView3(name) {
  const g = L.grid;
  const cx = ((-420 + 880) / 2 - g.origin[0]) * S - 12, cz = ((-170 + 220) / 2 - g.origin[1]) * S - 5;
  if (name === "top") camera.position.set(cx, 26, cz + 0.01);
  else if (name === "front") camera.position.set(cx, 7, cz + 20);
  else camera.position.set(cx + 12, 10, cz + 16);
  controls.target.set(cx, 0, cz);
  controls.update();
}
function build3d() {
  const g = L.grid, ox = g.origin[0], oy = g.origin[1];
  const px = (x) => (x - ox) * S - 12, pz = (y) => (y - oy) * S - 5;
  const zc = { 原料库: 0x3b82f6, CNC加工: 0xf59e0b, 装配区: 0x10b981, 成品库: 0x8b5cf6, 充电桩: 0xef4444 };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const box = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * S, 0.08, (y1 - y0) * S),
      new THREE.MeshStandardMaterial({ color: zc[z.name], transparent: true, opacity: 0.1 }));
    box.position.set(px((x0 + x1) / 2), 0.04, pz((y0 + y1) / 2));
    scene.add(box);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: zc[z.name] }));
    edges.position.copy(box.position);
    scene.add(edges);
  }
  for (const m of MACHINES) {
    const [x, y] = STATION_POS[m];
    const grp = makeMachine(scene, px(x), pz(y), machineTypeFor(m), 1.0);
    const base = MACH_COLOR[m];
    grp.traverse((o) => { if (o.isMesh && o.material.color) o.material.color.setHex(base); });
    stations[m] = { grp, base };
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 }));
    lamp.position.set(px(x), 3.0, pz(y));
    scene.add(lamp);
    stations[m].lamp = lamp;
    const sp = chipLabel(m, "#fde68a");
    sp.scale.multiplyScalar(1.5);
    sp.position.set(px(x) + 1.6, 2.6, pz(y) + 1.6);
    sp.userData.title = m;
    g3chips.push(sp);
    scene.add(sp);
  }
  agv = new THREE.Group();
  const abody = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 1.4),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  abody.position.y = 0.4;
  agv.add(abody);
  agv.position.set(px(-300), 0, pz(100));
  scene.add(agv);
  agvLine = new THREE.Line(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.8 }));
  agvLine.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  scene.add(agvLine);
  // G5 比例参照
  const hum = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 12), bm);
  body.position.y = 0.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), bm);
  head.position.y = 1.5;
  hum.add(body, head);
  hum.position.set(px(0) + 6, 0, pz(-100) + 4);
  scene.add(hum);
  const hl = chipLabel("人 1.7m", "#e2e8f0");
  hl.scale.multiplyScalar(1.3);
  hl.position.set(px(0) + 6, 2.4, pz(-100) + 4);
  scene.add(hl);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
  bar.position.set(px(-300), 0.05, pz(-100) + 4);
  scene.add(bar);
  const bl = chipLabel("5 m", "#e2e8f0");
  bl.scale.multiplyScalar(1.3);
  bl.position.set(px(-300), 1.4, pz(-100) + 4);
  scene.add(bl);
}
function stationPos(m) {
  const g = L.grid;
  const [x, y] = STATION_POS[m];
  return new THREE.Vector3((x - g.origin[0]) * S - 12, 0.45, (y - g.origin[1]) * S - 5);
}
function setStationState(m, state) {
  const st = stations[m];
  if (!st) return;
  const conf = { idle: [st.base, 0x000000, 0x22c55e], active: [0xfbbf24, 0x6b4a00, 0xfbbf24], fault: [0xb91c1c, 0x7a1216, 0xf85149] }[state];
  st.grp.traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: conf[0], metalness: 0.4, roughness: 0.5, emissive: conf[1] });
  });
  st.lamp.material = new THREE.MeshStandardMaterial({ color: conf[2], emissive: conf[2], emissiveIntensity: 0.9 });
}

function renderCmp() {
  const base = astarJS(null);
  const max = Math.max(BASE.baselineMakespan, base.makespan, faultRes ? faultRes.makespan : 0);
  const bar = (v) => `<div style="display:inline-block;width:${(v / max) * 90}px;height:8px;background:#d97706;border-radius:2px;vertical-align:middle"></div>`;
  $("cmp").innerHTML = `<table><tr><th>方案</th><th>makespan</th><th>展开</th><th>对比</th></tr>` +
    `<tr><td>基线串行</td><td>${BASE.baselineMakespan}h</td><td>-</td><td>${bar(BASE.baselineMakespan)}</td></tr>` +
    `<tr><td>A* 最优</td><td>${base.makespan.toFixed(2)}h</td><td>${base.expanded}</td><td>${bar(base.makespan)}</td></tr>` +
    (fault ? `<tr><td>A*+故障(${fault.machine})</td><td>${faultRes.makespan.toFixed(2)}h</td><td>${faultRes.expanded}</td><td>${bar(faultRes.makespan)}</td></tr>` : "") +
    "</table>" + (fault ? `<p class="alarm" style="color:var(--err)">故障注入：${fault.machine} 停机至 ${fault.until}h，重排后 ${faultRes.makespan.toFixed(2)}h</p>` : "");
}
function renderSteps() {
  $("steps").innerHTML = steps.map((s, i) => {
    const act = simT >= s.start && simT < s.end;
    const done = simT >= s.end;
    const prog = act ? ((simT - s.start) / (s.end - s.start)) * 100 : done ? 100 : 0;
    return `<div class="${act ? "act" : ""}" data-i="${i}">${done ? "✓" : act ? "▶" : "·"} ${s.name}（${s.machine}）${s.start}→${s.end}h` +
      (act || done ? `<div class="sprog"><i style="width:${prog}%"></i></div>` : "") + "</div>";
  }).join("");
  const actEl = $("steps").querySelector(".act");
  if (actEl) actEl.scrollIntoView({ block: "nearest" });
}
function renderGantt() {
  const span = makespan || 1;
  let html = `<div class="gantt-row"><div class="m">时间(h)</div><div class="gantt-track ruler">`;
  for (let t = 0; t <= Math.ceil(span / 5) * 5; t += 5) html += `<span class="tick" style="left:${(t / span) * 100}%">${t}</span>`;
  html += `<span class="cursor" style="left:${(Math.min(simT, span) / span) * 100}%"></span></div></div>`;
  html += MACHINES.map((m) => {
    const band = fault && fault.machine === m ? `<span class="fband" style="left:0;width:${(fault.until / span) * 100}%"></span>` : "";
    return `<div class="gantt-row"><div class="m">${m}</div><div class="gantt-track">${band}` +
      steps.filter((s) => s.machine === m).map((s) => {
        const cls = simT >= s.end ? "done" : simT >= s.start ? "act" : "";
        return `<div class="gantt-bar ${cls}" style="left:${(s.start / span) * 100}%;width:${Math.max(((s.end - s.start) / span) * 100, 3)}%" title="${s.name} ${s.start}→${s.end}h">${s.name}</div>`;
      }).join("") + "</div></div>";
  }).join("");
  $("gantt").innerHTML = html;
}
function renderClock() {
  $("vp-clock").textContent = `t = ${simT.toFixed(1)} h / ${makespan.toFixed(1)} h${playing ? " · 回放中" : ""}${fault ? " · 故障中" : ""}`;
}

function tick() {
  if (!playing) return;
  simT += 0.08 * speed;
  const cur = steps.find((s) => simT >= s.start && simT < s.end);
  curMachine = cur ? cur.machine : null;
  for (const m of MACHINES) setStationState(m, fault && fault.machine === m ? "fault" : (cur && cur.machine === m ? "active" : "idle"));
  if (cur) {
    const tp = stationPos(cur.machine);
    agv.position.lerp(tp, 0.15);
    const attr = agvLine.geometry.getAttribute("position");
    attr.setXYZ(0, agv.position.x, 0.3, agv.position.z);
    attr.setXYZ(1, tp.x, 0.3, tp.z);
    attr.needsUpdate = true;
  }
  renderSteps(); renderGantt(); renderClock();
  if (simT > makespan) { playing = false; $("play").textContent = "回放排产"; }
}

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
let pulseT = 0;
function animate() {
  requestAnimationFrame(animate);
  pulseT += 0.05;
  if (curMachine && stations[curMachine]) {
    stations[curMachine].lamp.material.emissiveIntensity = 0.6 + 0.4 * Math.sin(pulseT * 6);
  }
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("DOMContentLoaded", () => {
  init3d();
  $("fdm").innerHTML = MACHINES.map((m) => `<option>${m}</option>`).join("");
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/schedule_result.json").then((r) => r.json())])
    .then(([l, s]) => {
      L = l; BASE = s;
      steps = s.steps; makespan = s.makespan; expanded = s.expandedStates;
      build3d();
      setView3("iso");
      renderCmp(); renderSteps(); renderGantt(); renderClock();
      $("play").addEventListener("click", (e) => {
        playing = !playing;
        e.target.textContent = playing ? "暂停回放" : "回放排产";
      });
      $("reset").addEventListener("click", () => {
        playing = false; simT = 0; fault = null; faultRes = null; curMachine = null;
        steps = BASE.steps; makespan = BASE.makespan;
        $("play").textContent = "回放排产";
        for (const m of MACHINES) setStationState(m, "idle");
        renderCmp(); renderSteps(); renderGantt(); renderClock();
      });
      $("fault").addEventListener("click", () => {
        const m = $("fdm").value;
        fault = { machine: m, until: 6 };
        faultRes = astarJS(fault);
        if (faultRes) { steps = faultRes.steps; makespan = faultRes.makespan; }
        setStationState(m, "fault");
        renderCmp(); renderSteps(); renderGantt(); renderClock();
      });
      $("speed").addEventListener("change", (e) => { speed = +e.target.value; });
      $("view-top").addEventListener("click", () => setView3("top"));
      $("view-iso").addEventListener("click", () => setView3("iso"));
      $("view-front").addEventListener("click", () => setView3("front"));
      createTour([
        { title: "① 基线：按顺序干要 25 小时", caption: "11 道工序严格排队串行 = 25 小时，这是「不优化」的对照基线。", action: () => {} },
        { title: "② A* 搜索：只要 18 小时", caption: "A* 让不同机床并行、工序交错，压到 18 小时（快 28%）。右边对比表+对比条就是证据。", action: () => {} },
        { title: "③ 回放排产过程", caption: "当前工序黄条+机床黄脉冲+AGV 连线——看排产「怎么跑」。", action: () => { if (!playing) $("play").click(); } },
        { title: "④ 注入故障：机床坏了怎么办", caption: "选 CNC 点「注入故障」：红窗+红机床+重排，makespan 变长但仍故障下最优。", action: () => { $("fdm").value = "CNC"; $("fault").click(); } },
        { title: "⑤ 看三栏对比", caption: "基线 / A* / A*+故障 三行 makespan + 视觉条对比。", action: () => {} },
      ], { accent: "#fbbf24", border: "#b45309" });
      const ray3 = new THREE.Raycaster(), m3 = new THREE.Vector2();
      renderer.domElement.addEventListener("click", (e) => {
        m3.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        ray3.setFromCamera(m3, camera);
        const hits = ray3.intersectObjects(g3chips, false);
        if (hits.length) openCadPopup(hits[0].object.userData.title, hits[0].object.userData.pkg);
      });
      const hm = location.hash;
      const tm = hm.match(/t=([\d.]+)/);
      if (tm) {
        simT = +tm[1];
        const cur = steps.find((s) => simT >= s.start && simT < s.end);
        curMachine = cur ? cur.machine : null;
        for (const m of MACHINES) setStationState(m, fault && fault.machine === m ? "fault" : (cur && cur.machine === m ? "active" : "idle"));
        if (cur) {
          const tp = stationPos(cur.machine);
          agv.position.copy(tp);
          const attr = agvLine.geometry.getAttribute("position");
          attr.setXYZ(0, tp.x, 0.3, tp.z); attr.setXYZ(1, tp.x, 0.3, tp.z);
          attr.needsUpdate = true;
        }
        renderSteps(); renderGantt(); renderClock();
      }
      if (hm.includes("play")) { playing = true; $("play").textContent = "暂停回放"; }
      const fm = hm.match(/fault=([^&]+)/);
      if (fm) { $("fdm").value = decodeURIComponent(fm[1]); $("fault").click(); }
      setInterval(tick, 100);
      animate();
    });
});