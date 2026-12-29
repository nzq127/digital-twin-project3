/* 项目三仪表板：车间布局动画 + 齿轮箱参数台（预设切换）+ 排产甘特 + 紧固件库 + 日志/MQTT回退 */
const PRESETS = {
  default: "默认 · m2 z24/z72 i=3.0",
  heavy: "重载 · m3 z20/z60 i=3.0",
  fast: "高速 · m1.5 z18/z45 i=2.5",
};
let LAYOUT = null, SCHED = null, LOG = [];
let alarmOn = false, agvT = 0;

const $ = (id) => document.getElementById(id);
const fetchJson = (u) => fetch(u).then((r) => r.json());

function kpi(l, v) {
  return `<div class="kpi"><div class="l">${l}</div><div class="v">${v}</div></div>`;
}

function loadPreset(key) {
  return fetchJson(`Output_Data/gearbox_calc_${key}.json`).then((c) => {
    const rs = c.rules.filter((r) => r.passed).length;
    $("kpis").innerHTML =
      kpi("模数 m", c.pinion.module) + kpi("齿数 z1/z2", `${c.pinion.z}/${c.wheel.z}`) +
      kpi("中心距 a", c.centerDistance + " mm") + kpi("速比 i", c.ratio.toFixed(3)) +
      kpi("da1/da2", `${c.pinion.da}/${c.wheel.da}`) + kpi("df1/df2", `${c.pinion.df}/${c.wheel.df}`) +
      kpi("输出转速", c.outputRpm.toFixed(1) + " r/min") +
      kpi("轴承寿命", Math.round(c.bearingLifeH).toLocaleString() + " h") +
      kpi("设计规则", `${rs}/${c.rules.length} 通过`);
    $("bom").innerHTML =
      `<table><tr><th>#</th><th>零件</th><th>规格</th><th>数量</th><th>材料</th><th>单件kg</th><th>来源</th></tr>` +
      c.bom.map((b) => `<tr><td>${b.itemNo}</td><td>${b.name}</td><td>${b.spec}</td><td>${b.qty}</td>` +
        `<td>${b.material}</td><td>${b.unitMass}</td><td>${b.source}</td></tr>`).join("") + `</table>`;
    $("pv-asm").src = `CAD_Models/render/presets/${key}/gearbox_asm.svg?t=${Date.now()}`;
    $("pv-3d").src = `CAD_Models/render/presets/${key}/gearbox_3d.svg?t=${Date.now()}`;
    const base = `CAD_Models/presets/${key}/`;
    $("dl").innerHTML = ["gearbox_asm.dxf", "gearbox_3d.dxf", "part_gear.dxf",
      "part_shaft.dxf", "part_bearing.dxf", "part_flange.dxf", "part_housing.dxf"]
      .map((f) => `<a href="${base}${f}" download="${key}_${f}">下载 ${f}</a>`).join("");
  });
}

function drawWorkshop() {
  const cv = $("workshop"), ctx = cv.getContext("2d");
  const g = LAYOUT.grid, cell = g.cell;
  const W = g.cols * cell, H = g.rows * cell;
  const sx = cv.width / W, sy = cv.height / H;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#101a2c";
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#233047";
  for (const [c, r] of LAYOUT.blocked) {
    ctx.fillRect(g.origin[0] * sx + c * cell * sx, g.origin[1] * sy + r * cell * sy,
      cell * sx * 0.9, cell * sy * 0.9);
  }
  const zoneColor = { 原料库: "#3b82f6", CNC加工: "#f59e0b", 装配区: "#10b981", 成品库: "#8b5cf6", 充电桩: "#ef4444" };
  for (const z of LAYOUT.zones) {
    const [x0, y0, x1, y1] = z.rect;
    ctx.strokeStyle = zoneColor[z.name] || "#64748b";
    ctx.lineWidth = 2;
    ctx.strokeRect((x0 - g.origin[0]) * sx, (y0 - g.origin[1]) * sy,
      (x1 - x0) * sx, (y1 - y0) * sy);
    ctx.fillStyle = zoneColor[z.name] || "#64748b";
    ctx.font = "12px sans-serif";
    ctx.fillText(z.name, (x0 - g.origin[0]) * sx + 6, (y1 - g.origin[1]) * sy + 16);
  }
  ctx.strokeStyle = "#5eead4";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  LAYOUT.journey.forEach((name, i) => {
    const p = LAYOUT.waypoints[name];
    const x = (p[0] - g.origin[0]) * sx, y = (p[1] - g.origin[1]) * sy;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.font = "11px sans-serif";
  LAYOUT.journey.forEach((name) => {
    const p = LAYOUT.waypoints[name];
    const x = (p[0] - g.origin[0]) * sx, y = (p[1] - g.origin[1]) * sy;
    ctx.fillStyle = "#5eead4";
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
    ctx.fillStyle = "#9fb0c7";
    ctx.fillText(name, x + 8, y - 6);
  });
  const n = LAYOUT.journey.length - 1;
  const seg = Math.min(Math.floor(agvT), n);
  const f = agvT - seg;
  const a = LAYOUT.waypoints[LAYOUT.journey[seg]];
  const b = LAYOUT.waypoints[LAYOUT.journey[Math.min(seg + 1, n)]];
  const ax = (a[0] - g.origin[0]) * sx, ay = (a[1] - g.origin[1]) * sy;
  const bx = (b[0] - g.origin[0]) * sx, by = (b[1] - g.origin[1]) * sy;
  ctx.fillStyle = alarmOn ? "#f87171" : "#fbbf24";
  ctx.beginPath();
  ctx.arc(ax + (bx - ax) * f, ay + (by - ay) * f, 7, 0, 7);
  ctx.fill();
  if (alarmOn) {
    const cnc = LAYOUT.zones.find((z) => z.name === "CNC加工");
    if (cnc) {
      const cx = ((cnc.rect[0] + cnc.rect[2]) / 2 - g.origin[0]) * sx;
      const cy = ((cnc.rect[1] + cnc.rect[3]) / 2 - g.origin[1]) * sy;
      ctx.strokeStyle = "#f87171"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.stroke();
      ctx.fillStyle = "#f87171"; ctx.font = "12px sans-serif";
      ctx.fillText("轴承超温 84°C > 82°C", cx - 60, cy - 20);
    }
  }
  agvT = (agvT + 0.01) % n;
  requestAnimationFrame(drawWorkshop);
}

function renderGantt() {
  const span = SCHED.makespan || 1;
  $("gantt").innerHTML = SCHED.gantt.map((row) => {
    const bars = row.bars.map((b) => {
      const left = (b.start / span) * 100, w = Math.max(((b.end - b.start) / span) * 100, 2);
      return `<div class="gantt-bar" style="left:${left}%;width:${w}%" title="${b.task}">${b.task}</div>`;
    }).join("");
    return `<div class="gantt-row"><div class="m">${row.machine}</div><div class="gantt-track">${bars}</div></div>`;
  }).join("") +
    `<div class="muted" style="margin-top:6px">A* makespan=${SCHED.makespan}h · 基线=${SCHED.baselineMakespan}h · 优化=${SCHED.improvementPct}% · 展开状态=${SCHED.expandedStates}</div>`;
}

function renderFasteners() {
  return fetchJson("Output_Data/fasteners.json").then((f) => {
    $("pv-fb").src = `CAD_Models/render/fastener_blocks.svg?t=${Date.now()}`;
    $("fb-table").innerHTML =
      `<table><tr><th>种类</th><th>GB</th><th>朝向</th><th>块</th></tr>` +
      f.kinds.map((k) => `<tr><td>${k.kind}</td><td>${k.gb}</td><td>${k.orientations.join("/")}</td>` +
        `<td>${k.blocks.side} / ${k.blocks.end}</td></tr>`).join("") + `</table>`;
  });
}

function renderLog() {
  return fetchJson("Output_Data/simulation_log.json").then((msgs) => {
    LOG = msgs;
    alarmOn = msgs.some((m) => m.topic.endsWith("/temp") && m.payload.tempC > 82);
    $("log").innerHTML = msgs.map((m) =>
      `<div class="${m.payload.alarm ? "alarm" : ""}"><span class="t">${m.topic}</span>` +
      `${JSON.stringify(m.payload)}</div>`).join("");
  });
}

function connectMqtt() {
  if (typeof mqtt === "undefined") {
    $("mqtt-badge").textContent = "MQTT：本地回退（broker 不可达）";
    $("mqtt-badge").className = "badge err";
    return;
  }
  const client = mqtt.connect("wss://broker.emqx.io:8081/mqtt", {
    reconnectPeriod: 3000, connectTimeout: 5000,
  });
  client.on("connect", () => {
    $("mqtt-badge").textContent = "MQTT：broker 在线";
    $("mqtt-badge").className = "badge ok";
    client.subscribe("factory/#");
  });
  client.on("message", (topic, payload) => {
    try {
      const p = JSON.parse(payload);
      if (topic.endsWith("/temp") && p.tempC > 82) alarmOn = true;
      $("log").insertAdjacentHTML("afterbegin",
        `<div><span class="t">${topic}</span>${JSON.stringify(p)}</div>`);
    } catch (e) { /* 坏数据容错：忽略 */ }
  });
  client.on("error", () => {
    $("mqtt-badge").textContent = "MQTT：本地回退（broker 不可达）";
    $("mqtt-badge").className = "badge err";
  });
}

window.addEventListener("DOMContentLoaded", () => {
  $("preset").innerHTML = Object.entries(PRESETS)
    .map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("preset").addEventListener("change", (e) => loadPreset(e.target.value));
  Promise.all([fetchJson("Output_Data/layout.json"), fetchJson("Output_Data/schedule_result.json")])
    .then(([l, s]) => {
      LAYOUT = l; SCHED = s;
      const cv = $("workshop");
      cv.width = 900; cv.height = 320;
      drawWorkshop(); renderGantt();
    });
  loadPreset("default");
  renderFasteners();
  renderLog();
  connectMqtt();
});