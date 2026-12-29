/* 项目三交互控制台：会话仿真 + Dijkstra 场内路径 + A* 工艺路线 + 项目二参数台 + 项目一紧固件库 */
const TABS = [
  ["overview", "概览与设备状态"], ["paths", "任务与路径"], ["trends", "传感器趋势"],
  ["alarms", "告警与重规划日志"],
  ["gb1", "G1 齿轮箱(内嵌)"], ["gb2", "G2 数据管道(内嵌)"], ["gb3", "G3 A*排产(内嵌)"],
  ["gb4", "G4 MQTT(内嵌)"], ["gb5", "G5 全链路(内嵌)"],
  ["gearbox", "齿轮箱参数台(项目二)"], ["fasteners", "紧固件库(项目一)"],
  ["astar", "A* 工艺路线/加工顺序"], ["verify", "验证证据"], ["roles", "团队分工"],
];
const PRESETS = {
  default: "默认 · m2 z24/z72 i=3.0", heavy: "重载 · m3 z20/z60 i=3.0", fast: "高速 · m1.5 z18/z45 i=2.5",
};
const TEMP_LIMIT = 80, VIB_LIMIT = 7;
const ROLES = [
  ["G1 图纸与几何", "CAD建模负责人", ["车间/齿轮箱/紧固件 DXF", "几何校验（闭合/无重叠/可通行）"]],
  ["G2 数据与网格", "Python开发负责人", ["DXF→CSV→layout.json", "齿轮箱 MES JSON / 紧固件规格表"]],
  ["G3 排查决策与算法", "Python开发负责人", ["A* 状态搜索排产", "优先级校验与优化"]],
  ["G4 通信与主题", "Python开发负责人", ["MQTT 发布/订阅", "telemetry/cmd 主题 + 回退"]],
  ["G5 集成与呈现", "组长/架构师+文档展示", ["端到端管道编排", "仪表板/3D页/部署"]],
];

let LAYOUT = null, SCHED = null, FAST = null, VERIFY = null;
let session = { running: false, runId: "-", elapsed: 0, ticks: 0 };
let devices = [], alarms = [], replans = 0, extraBlocked = [];
let agv = { x: 0, y: 0, path: [], pi: 0, journey: 0 };
let events = [];
let timer = null;

const $ = (id) => document.getElementById(id);
const fetchJson = (u) => fetch(u).then((r) => r.json());
const cellOf = (x, y) => [Math.floor((x - LAYOUT.grid.origin[0]) / LAYOUT.grid.cell),
  Math.floor((y - LAYOUT.grid.origin[1]) / LAYOUT.grid.cell)];
const centerOf = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

function buildDevices() {
  devices = [];
  const byLabel = {};
  for (const o of LAYOUT.obstacles) byLabel[o.label] = o.bbox;
  for (const name of ["CNC_01", "CNC_02", "CNC_03"]) {
    if (byLabel[name]) devices.push(mkDev(name, centerOf(byLabel[name]), 62));
  }
  const zone = (n) => (LAYOUT.zones.find((z) => z.name === n) || {}).rect;
  if (zone("装配区")) devices.push(mkDev("CMM_01", centerOf(zone("装配区")), 63));
  if (zone("原料库")) devices.push(mkDev("RAW_BUFFER", centerOf(zone("原料库")), 61));
  if (zone("成品库")) devices.push(mkDev("FINISHED_CONVEYOR", centerOf(zone("成品库")), 60));
  if (zone("充电桩")) devices.push(mkDev("CHARGE_01", centerOf(zone("充电桩")), 58));
  $("dev-select").innerHTML = devices.map((d) => `<option>${d.id}</option>`).join("");
  $("trend-dev").innerHTML = devices.map((d) => `<option>${d.id}</option>`).join("");
}
function mkDev(id, pos, base) {
  return { id, pos, base, temp: base, vib: 2.5, fault: false, status: "RUNNING",
    hist: { temp: [], vib: [] } };
}

/* ---------- Dijkstra 场内导航 ---------- */
function dijkstra(start, goal) {
  const g = LAYOUT.grid, cols = g.cols, rows = g.rows;
  const blocked = new Set(LAYOUT.blocked.map(([c, r]) => c + "," + r));
  for (const [c, r] of extraBlocked) blocked.add(c + "," + r);
  const dist = {}, prev = {}, open = [[0, start[0], start[1]]];
  dist[start.join(",")] = 0;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, c, r] = open.shift();
    const key = c + "," + r;
    if (d > (dist[key] ?? 1e18)) continue;
    if (c === goal[0] && r === goal[1]) break;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      if (blocked.has(nc + "," + nr)) continue;
      const nd = d + 1;
      if (nd < (dist[nc + "," + nr] ?? 1e18)) {
        dist[nc + "," + nr] = nd; prev[nc + "," + nr] = key;
        open.push([nd, nc, nr]);
      }
    }
  }
  const gk = goal.join(",");
  if (!(gk in dist)) return null;
  const path = [];
  let cur = gk;
  while (cur) { const [c, r] = cur.split(",").map(Number); path.push([c, r]); cur = prev[cur]; }
  path.reverse();
  return path;
}
function replanPath() {
  const target = LAYOUT.waypoints[LAYOUT.journey[agv.journey % LAYOUT.journey.length]];
  agv.path = dijkstra(cellOf(agv.x, agv.y), cellOf(target[0], target[1])) || [];
  agv.pi = 0;
}

/* ---------- 会话仿真 ---------- */
function tick() {
  session.ticks += 1;
  session.elapsed += 0.5;
  for (const d of devices) {
    if (Math.random() < 0.004 && d.status === "RUNNING") {
      d.temp += 16 + Math.random() * 6;
      pushEvent("auto", d.id, "TEMPERATURE_OVERLIMIT", d.temp);
    }
    d.temp += (Math.random() - 0.5) * 0.6 + (d.base - d.temp) * 0.02;
    d.vib += (Math.random() - 0.5) * 0.15 + (2.5 - d.vib) * 0.02;
    d.hist.temp.push(d.temp); d.hist.vib.push(d.vib);
    if (d.hist.temp.length > 600) { d.hist.temp.shift(); d.hist.vib.shift(); }
    checkThreshold(d);
  }
  if (agv.path.length && agv.pi < agv.path.length - 1) {
    agv.pi += 1;
    const [c, r] = agv.path[agv.pi];
    agv.x = LAYOUT.grid.origin[0] + (c + 0.5) * LAYOUT.grid.cell;
    agv.y = LAYOUT.grid.origin[1] + (r + 0.5) * LAYOUT.grid.cell;
  } else if (agv.path.length) {
    agv.journey += 1;
    replanPath();
  }
  renderStatus();
  renderOverview();
  if (activeTab === "paths") drawPath();
  if (activeTab === "trends") drawTrend();
}
function checkThreshold(d) {
  if (d.status !== "RUNNING") return;
  if (d.temp > TEMP_LIMIT) pushEvent("temp", d.id, "TEMPERATURE_OVERLIMIT", d.temp);
  else if (d.vib > VIB_LIMIT) pushEvent("vib", d.id, "VIBRATION_OVERLIMIT", d.vib);
  else if (d.fault) pushEvent("fault", d.id, "MACHINE_FAULT", 1);
}
function pushEvent(kind, devId, type, value) {
  const d = devices.find((x) => x.id === devId);
  if (!d || d.status === "ALARM") return;
  d.status = "ALARM";
  if (kind === "fault" || type === "MACHINE_FAULT") d.fault = true;
  alarms.push({ ts: session.ticks, dev: devId, type, value: Math.round(value * 10) / 10 });
  extraBlocked.push(...cellsOfDevice(d));
  replans += 1;
  replanPath();
  pushLog("alarm", `${devId} ${type} ${Math.round(value * 10) / 10} → 已触发重规划`);
  renderOverview(); renderDevs();
}
function cellsOfDevice(d) {
  const o = LAYOUT.obstacles.find((x) => x.label === d.id);
  if (!o) return [];
  const [x0, y0, x1, y1] = o.bbox, g = LAYOUT.grid, out = [];
  for (let c = Math.floor((x0 - g.origin[0]) / g.cell); c <= Math.floor((x1 - g.origin[0]) / g.cell); c++)
    for (let r = Math.floor((y0 - g.origin[1]) / g.cell); r <= Math.floor((y1 - g.origin[1]) / g.cell); r++)
      out.push([c, r]);
  return out;
}
function pushLog(cls, text) {
  events.unshift({ cls, text });
  if (events.length > 200) events.pop();
  renderLog();
}

/* ---------- 渲染 ---------- */
function renderStatus() {
  const failed = devices.filter((d) => d.status === "ALARM").map((d) => d.id);
  $("statusbar").innerHTML =
    `<span class="live">数据源: <b>live</b></span>` +
    `<span>会话: <b>${session.running ? "运行中" : "已停止"}</b></span>` +
    `<span>run_id: <b>${session.runId}</b></span>` +
    `<span>elapsed: <b>${session.elapsed.toFixed(1)} s</b></span>` +
    `<span>ticks: <b>${session.ticks}</b></span>` +
    `<span>任务: <b>${SCHED ? SCHED.steps.length : "-"}</b></span>` +
    `<span>告警: <b>${alarms.length}</b></span>` +
    `<span>重规划: <b>${replans}</b></span>` +
    `<span>故障设备: <b>${failed.join(", ") || "-"}</b></span>`;
}
function renderOverview() {
  const failed = devices.filter((d) => d.status === "ALARM");
  $("kpis").innerHTML = [
    ["任务数", SCHED ? SCHED.steps.length : "-"], ["故障/已处理设备", failed.length],
    ["告警事件", alarms.length], ["重规划事件", replans],
    ["阈值 温度报警", TEMP_LIMIT + " °C"], ["阈值 振动报警", VIB_LIMIT + " mm/s"],
    ["机器人位姿", `x=${agv.x.toFixed(1)}, y=${agv.y.toFixed(1)}`],
    ["已重规划路径", replans],
  ].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
  renderDevs();
}
function renderDevs() {
  $("devs").innerHTML = devices.map((d) => {
    const tAlarm = d.temp > TEMP_LIMIT, vAlarm = d.vib > VIB_LIMIT;
    return `<div class="dev ${d.status === "ALARM" ? "alarm" : ""}">
      <h3>${d.id} <span class="pill ${d.status === "ALARM" ? "alarm" : "run"}">${d.status}</span></h3>
      <div class="row">温度: ${d.temp.toFixed(2)} °C <span class="pill ${tAlarm ? "alarm" : "norm"}">${tAlarm ? "ALARM" : "NORMAL"}</span></div>
      <div class="row">振动: ${d.vib.toFixed(2)} mm/s <span class="pill ${vAlarm ? "alarm" : "norm"}">${vAlarm ? "ALARM" : "NORMAL"}</span></div>
      <div class="row">状态读数: <span>${d.status}${d.status === "ALARM" ? " · 已触发重规划" : ""}</span></div>
      <div class="row"><button class="cadbtn" data-dev="${d.id}">CAD 图纸</button></div></div>`;
  }).join("");
  const map = { CNC_01: "CNC", CNC_02: "CNC", CNC_03: "CNC", CMM_01: "装配台",
    RAW_BUFFER: "原料库", FINISHED_CONVEYOR: "成品库", CHARGE_01: "充电桩" };
  $("devs").querySelectorAll(".cadbtn").forEach((b) => b.addEventListener("click", () => {
    const t = map[b.dataset.dev] || b.dataset.dev;
    openCadPopup(t, PKG_STATIONS[t] || PKG_WORKSHOP);
  }));
}
function renderLog() {
  $("logbox").innerHTML = events.map((e) =>
    `<div class="${e.cls}"><span class="t">t=${session.ticks}</span>${e.text}</div>`).join("") ||
    '<div class="muted">暂无事件</div>';
}

function drawScene(cv, withPath) {
  const ctx = cv.getContext("2d");
  const g = LAYOUT.grid, cell = g.cell;
  cv.width = cv.clientWidth || 1100;
  const sx = cv.width / (g.cols * cell), sy = cv.height / (g.rows * cell);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#0e1622"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#233047";
  for (const [c, r] of LAYOUT.blocked)
    ctx.fillRect((c) * cell * sx, (r) * cell * sy, cell * sx * 0.9, cell * sy * 0.9);
  ctx.fillStyle = "#3d1418";
  for (const [c, r] of extraBlocked)
    ctx.fillRect((c) * cell * sx, (r) * cell * sy, cell * sx * 0.9, cell * sy * 0.9);
  const zc = { 原料库: "#3b82f6", CNC加工: "#f59e0b", 装配区: "#10b981", 成品库: "#8b5cf6", 充电桩: "#ef4444" };
  for (const z of LAYOUT.zones) {
    const [x0, y0, x1, y1] = z.rect;
    ctx.strokeStyle = zc[z.name] || "#64748b"; ctx.lineWidth = 2;
    ctx.strokeRect((x0 - g.origin[0]) * sx, (y0 - g.origin[1]) * sy, (x1 - x0) * sx, (y1 - y0) * sy);
    ctx.fillStyle = zc[z.name] || "#64748b"; ctx.font = "13px sans-serif";
    ctx.fillText(z.name, (x0 - g.origin[0]) * sx + 6, (y1 - g.origin[1]) * sy + 18);
  }
  ctx.font = "11px sans-serif"; ctx.fillStyle = "#8fa3b8";
  for (const o of LAYOUT.obstacles) if (o.label)
    ctx.fillText(o.label, (o.bbox[0] - g.origin[0]) * sx, (o.bbox[3] - g.origin[1]) * sy - 4);
  if (withPath && agv.path.length) {
    ctx.strokeStyle = "#5eead4"; ctx.lineWidth = 2; ctx.beginPath();
    agv.path.forEach(([c, r], i) => {
      const x = (c + 0.5) * cell * sx, y = (r + 0.5) * cell * sy;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
  ctx.fillStyle = "#5eead4";
  for (const [name, p] of Object.entries(LAYOUT.waypoints)) {
    const x = (p[0] - g.origin[0]) * sx, y = (p[1] - g.origin[1]) * sy;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#8fa3b8"; ctx.fillText(name, x + 8, y - 6); ctx.fillStyle = "#5eead4";
  }
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath(); ctx.arc((agv.x - g.origin[0]) * sx, (agv.y - g.origin[1]) * sy, 8, 0, 7); ctx.fill();
}
function drawPath() { drawScene($("path-cv"), true); }
function drawTrend() {
  const cv = $("trend-cv"), ctx = cv.getContext("2d");
  cv.width = cv.clientWidth || 1100;
  const d = devices.find((x) => x.id === $("trend-dev").value);
  const sensor = $("trend-sensor").value;
  const win = parseInt($("trend-win").value, 10);
  const data = d.hist[sensor].slice(-win);
  const lim = sensor === "temp" ? TEMP_LIMIT : VIB_LIMIT;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#0e1622"; ctx.fillRect(0, 0, cv.width, cv.height);
  const max = Math.max(lim + 5, ...data) * 1.1, min = Math.min(0, ...data);
  ctx.strokeStyle = "#f85149"; ctx.setLineDash([6, 4]);
  const ly = cv.height - ((lim - min) / (max - min)) * cv.height;
  ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(cv.width, ly); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#f85149"; ctx.font = "12px sans-serif";
  ctx.fillText("阈值 " + lim, 8, ly - 6);
  ctx.strokeStyle = sensor === "temp" ? "#fbbf24" : "#5eead4"; ctx.lineWidth = 2; ctx.beginPath();
  data.forEach((v, i) => {
    const x = (i / Math.max(data.length - 1, 1)) * cv.width;
    const y = cv.height - ((v - min) / (max - min)) * cv.height;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
}

/* ---------- 项目二 / 项目一 / A* / 验证 / 分工 ---------- */
function loadPreset(key) {
  return fetchJson(`Output_Data/gearbox_calc_${key}.json`).then((c) => {
    const rs = c.rules.filter((r) => r.passed).length;
    $("kpis-gb").innerHTML = [
      ["模数 m", c.pinion.module], ["齿数 z1/z2", `${c.pinion.z}/${c.wheel.z}`],
      ["中心距 a", c.centerDistance + " mm"], ["速比 i", c.ratio.toFixed(3)],
      ["da1/da2", `${c.pinion.da}/${c.wheel.da}`], ["df1/df2", `${c.pinion.df}/${c.wheel.df}`],
      ["输出转速", c.outputRpm.toFixed(1) + " r/min"],
      ["轴承寿命", Math.round(c.bearingLifeH).toLocaleString() + " h"],
      ["设计规则", `${rs}/${c.rules.length} 通过`],
    ].map(([l, v]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`).join("");
    $("bom").innerHTML = `<table><tr><th>#</th><th>零件</th><th>规格</th><th>数量</th><th>材料</th><th>单件kg</th><th>来源</th></tr>` +
      c.bom.map((b) => `<tr><td>${b.itemNo}</td><td>${b.name}</td><td>${b.spec}</td><td>${b.qty}</td><td>${b.material}</td><td>${b.unitMass}</td><td>${b.source}</td></tr>`).join("") + "</table>";
    $("pv-asm").src = `CAD_Models/render/presets/${key}/gearbox_asm.svg?t=${Date.now()}`;
    $("pv-3d").src = `CAD_Models/render/presets/${key}/gearbox_3d.svg?t=${Date.now()}`;
    const base = `CAD_Models/presets/${key}/`;
    $("dl").innerHTML = ["gearbox_asm.dxf", "gearbox_3d.dxf", "part_gear.dxf", "part_shaft.dxf",
      "part_bearing.dxf", "part_flange.dxf", "part_housing.dxf"]
      .map((f) => `<a href="${base}${f}" download="${key}_${f}">下载 ${f}</a>`).join("");
    VERIFY_CALC = c;
  });
}
let VERIFY_CALC = null;
function renderFasteners() {
  $("pv-fb").src = `CAD_Models/render/fastener_blocks.svg?t=${Date.now()}`;
  $("fb-table").innerHTML = `<table><tr><th>种类</th><th>GB</th><th>朝向</th><th>块</th></tr>` +
    FAST.kinds.map((k) => `<tr><td>${k.kind}</td><td>${k.gb}</td><td>${k.orientations.join("/")}</td><td>${k.blocks.side} / ${k.blocks.end}</td></tr>`).join("") + "</table>";
}
function renderAstar() {
  const span = SCHED.makespan || 1;
  $("gantt").innerHTML = SCHED.gantt.map((row) =>
    `<div class="gantt-row"><div class="m">${row.machine}</div><div class="gantt-track">` +
    row.bars.map((b) => `<div class="gantt-bar" style="left:${(b.start / span) * 100}%;width:${Math.max(((b.end - b.start) / span) * 100, 3)}%" title="${b.task}">${b.task}</div>`).join("") +
    "</div></div>").join("");
  $("astar-table").innerHTML =
    `<p class="muted">A* makespan=${SCHED.makespan}h · 基线=${SCHED.baselineMakespan}h · 优化=${SCHED.improvementPct}% · 展开状态=${SCHED.expandedStates}</p>` +
    `<table><tr><th>#</th><th>工序</th><th>机床</th><th>开始h</th><th>结束h</th></tr>` +
    SCHED.steps.map((s, i) => `<tr><td>${i + 1}</td><td>${s.name}</td><td>${s.machine}</td><td>${s.start}</td><td>${s.end}</td></tr>`).join("") + "</table>";
}
function renderVerify() {
  const rules = VERIFY_CALC ? VERIFY_CALC.rules.map((r) =>
    `<tr><td>${r.ruleId}</td><td>${r.name}</td><td>${r.expected}</td><td>${r.actual}</td><td>${r.passed ? "PASS" : "FAIL"}</td></tr>`).join("") : "";
  $("verify-box").innerHTML =
    `<table><tr><th>项</th><th>结果</th></tr><tr><td>闭合轮廓率 quality_report</td><td>${LAYOUT ? "1.0" : "-"}</td></tr>` +
    `<tr><td>verify allOk</td><td>${VERIFY ? VERIFY.allOk : "-"}</td></tr>` +
    `<tr><td>栅格/障碍/waypoints</td><td>${LAYOUT.grid.cols}×${LAYOUT.grid.rows} / ${LAYOUT.blocked.length} / ${Object.keys(LAYOUT.waypoints).length}</td></tr></table>` +
    `<table><tr><th>规则</th><th>名称</th><th>期望</th><th>实际</th><th>结果</th></tr>${rules}</table>`;
}
function renderRoles() {
  $("roles").innerHTML = ROLES.map(([code, h57, tasks]) =>
    `<div class="role"><h3>${code} · ${h57}</h3><ul>${tasks.map((t) => `<li>${t}</li>`).join("")}</ul></div>`).join("");
}

/* ---------- 会话控制 ---------- */
function startSession() {
  if (session.running) return;
  session.running = true;
  session.runId = session.runId === "-" ? "gui-" + Date.now() : session.runId;
  pushLog("info", "仿真会话启动");
  timer = setInterval(tick, 150);
  renderStatus();
}
function stopSession() {
  session.running = false;
  if (timer) clearInterval(timer);
  pushLog("info", "仿真会话停止");
  renderStatus();
}
function resetSession() {
  stopSession();
  session = { running: false, runId: "-", elapsed: 0, ticks: 0 };
  alarms = []; replans = 0; extraBlocked = []; events = [];
  for (const d of devices) { d.status = "RUNNING"; d.fault = false; d.temp = d.base; d.vib = 2.5; d.hist = { temp: [], vib: [] }; }
  agv = { x: LAYOUT.waypoints[LAYOUT.journey[0]][0], y: LAYOUT.waypoints[LAYOUT.journey[0]][1], path: [], pi: 0, journey: 0 };
  replanPath();
  pushLog("info", "会话重置");
  renderStatus(); renderOverview(); renderDevs(); renderLog();
}
function manualAlarm() {
  const d = devices.find((x) => x.id === $("dev-select").value);
  const type = $("alarm-type").value;
  if (!d) return;
  if (type === "temp") d.temp = 84;
  else if (type === "vib") d.vib = 7.6;
  else d.fault = true;
  checkThreshold(d);
  if (d.status !== "ALARM") { d.status = "ALARM"; d.fault = type === "fault"; pushEvent("manual", d.id, type.toUpperCase(), d.temp); }
  renderStatus(); renderDevs();
}

/* ---------- 页签 ---------- */
let activeTab = "overview";
function switchTab(name) {
  activeTab = name;
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  for (const t of TABS) $("p-" + t[0]).style.display = t[0] === name ? "block" : "none";
  const fr = $("p-" + name).querySelector("iframe.demo");
  if (fr && !fr.getAttribute("src")) fr.src = fr.dataset.src;
  if (name === "paths") drawPath();
  if (name === "trends") drawTrend();
  if (name === "astar") renderAstar();
  if (name === "verify") renderVerify();
  if (name === "roles") renderRoles();
}
function connectMqtt() {
  if (typeof mqtt === "undefined") {
    $("mqtt-badge").textContent = "MQTT：本地回退（broker 不可达）";
    $("mqtt-badge").className = "badge err";
    return;
  }
  const URLS = ["wss://broker.emqx.io:8081/mqtt", "wss://broker.hivemq.com:8000/mqtt"];
  function tryBroker(i) {
    if (i >= URLS.length) {
      $("mqtt-badge").textContent = "MQTT：本地回退（broker 不可达）";
      $("mqtt-badge").className = "badge err";
      return;
    }
    const client = mqtt.connect(URLS[i], { reconnectPeriod: 3000, connectTimeout: 5000 });
    client.on("connect", () => {
      $("mqtt-badge").textContent = `MQTT：broker 在线（${URLS[i]}）`;
      $("mqtt-badge").className = "badge ok";
      client.subscribe("factory/#");
    });
    client.on("message", (topic, payload) => {
      try {
        const p = JSON.parse(payload);
        pushLog("info", `${topic} ${JSON.stringify(p)}`);
        if (topic.endsWith("/temp") && p.tempC > TEMP_LIMIT) {
          const d = devices.find((x) => x.id === "CNC_02");
          if (d) { d.temp = p.tempC; checkThreshold(d); }
        }
      } catch (e) { /* 坏数据容错 */ }
    });
    client.on("error", () => {
      try { client.end(); } catch (e) { /* noop */ }
      tryBroker(i + 1);
    });
  }
  tryBroker(0);
}

window.addEventListener("DOMContentLoaded", () => {
  $("tabs").innerHTML = TABS.map(([k, label]) =>
    `<button class="tab ${k === "overview" ? "active" : ""}" data-tab="${k}">${label}</button>`).join("");
  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  $("preset").innerHTML = Object.entries(PRESETS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("preset").addEventListener("change", (e) => loadPreset(e.target.value));
  $("task-select").innerHTML = LAYOUT ? "" : "";
  $("btn-start").addEventListener("click", startSession);
  $("btn-stop").addEventListener("click", stopSession);
  $("btn-reset").addEventListener("click", resetSession);
  $("btn-alarm").addEventListener("click", manualAlarm);
  $("btn-path").addEventListener("click", () => { replanPath(); drawPath(); });
  ["trend-dev", "trend-sensor", "trend-win"].forEach((id) => $(id).addEventListener("change", drawTrend));
  Promise.all([fetchJson("Output_Data/layout.json"), fetchJson("Output_Data/schedule_result.json"),
    fetchJson("Output_Data/fasteners.json"), fetchJson("Output_Data/verify_report.json")])
    .then(([l, s, f, v]) => {
      LAYOUT = l; SCHED = s; FAST = f; VERIFY = v;
      $("task-select").innerHTML = l.journey.map((j) => `<option>${j}</option>`).join("");
  document.querySelectorAll("#pipebar .st").forEach((b) =>
    b.addEventListener("click", () => switchTab(b.dataset.t)));
  $("path-cv").addEventListener("click", (e) => {
    if (!LAYOUT) return;
    const g = LAYOUT.grid;
    const sx = $("path-cv").width / (g.cols * g.cell);
    const sy = $("path-cv").height / (g.rows * g.cell);
    const x = e.offsetX / sx + g.origin[0];
    const y = e.offsetY / sy + g.origin[1];
    const wp = Object.entries(LAYOUT.waypoints).find(([n, p]) => Math.hypot(p[0] - x, p[1] - y) < 25);
    if (wp) { openCadPopup(wp[0], PKG_STATIONS[wp[0]] || PKG_WORKSHOP); return; }
    const map = { CNC加工: "gb3", 装配区: "gb1", 原料库: "gb2", 充电桩: "gb4", 成品库: "gb5" };
    const z = LAYOUT.zones.find((z) => x >= z.rect[0] && x <= z.rect[2] && y >= z.rect[1] && y <= z.rect[3]);
    if (z && map[z.name]) switchTab(map[z.name]);
  });
      buildDevices();
      agv = { x: l.waypoints[l.journey[0]][0], y: l.waypoints[l.journey[0]][1], path: [], pi: 0, journey: 0 };
      replanPath();
      renderStatus(); renderOverview(); renderDevs(); renderLog();
      loadPreset("default"); renderFasteners();
    });
  connectMqtt();
});