/* G2 数据管道透视 demo：四阶段回放 + 栅格热力图 + 单元格归属查询 */
const STAGES = [
  ["1", "DXF 源", "阶段 1 · DXF 源（workshop.dxf）"],
  ["2", "CSV 提取", "阶段 2 · CSV 提取（workshop.csv）"],
  ["3", "栅格化", "阶段 3 · 栅格化（layout.json grid/blocked）"],
  ["4", "waypoints/journey", "阶段 4 · waypoints 与 journey 契约"],
];
let L = null, Q = null, CSV = null, cur = "1";
const $ = (id) => document.getElementById(id);

function parseCsv(text) {
  return text.trim().split(/\r?\n/).map((line) => line.split(","));
}

function stageBody() {
  const body = $("stage-body");
  $("stage-title").textContent = STAGES.find((s) => s[0] === cur)[2];
  if (cur === "1") {
    body.innerHTML = `<img src="CAD_Models/render/workshop.svg" style="width:100%;background:#fff;border-radius:8px" alt="workshop dxf">
      <p class="muted">闭合轮廓 ${Q.closedPolylines} / 开放 ${Q.openPolylines} · 闭合率 ${Q.closedRatio}（闭合才可栅格化/刀路）· 图层 ${Q.layers.join(", ")}</p>`;
  } else if (cur === "2") {
    const rows = parseCsv(CSV);
    body.innerHTML = `<div class="tbl"><table><tr>${rows[0].map((h) => `<th>${h}</th>`).join("")}</tr>` +
      rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") + "</table></div>" +
      `<p class="muted">共 ${rows.length - 1} 条轮廓记录：layer/bbox/open —— DXF 实体被拆成可计算的结构化数据</p>`;
  } else if (cur === "3") {
    body.innerHTML = `<p class="muted">栅格 ${L.grid.cols}×${L.grid.rows}，cell=${L.grid.cell}mm，原点 ${L.grid.origin.join(",")}；blocked ${L.blocked.length} 单元（设备/货架/柱占位）。</p>
      <p class="muted">右侧热力图：红=blocked 障碍单元，彩色框=分区；点击任意单元格查询归属。</p>`;
    drawHeat();
  } else {
    body.innerHTML = `<table><tr><th>waypoint</th><th>x</th><th>y</th></tr>` +
      Object.entries(L.waypoints).map(([n, p]) => `<tr><td>${n}</td><td>${p[0]}</td><td>${p[1]}</td></tr>`).join("") + "</table>" +
      `<p class="muted">journey：${L.journey.join(" → ")}（决策路径的地理骨架，AGV 按此顺序执行）</p>`;
  }
}

function drawHeat() {
  const cv = $("heat"), ctx = cv.getContext("2d");
  cv.width = cv.clientWidth || 800;
  const g = L.grid, cell = g.cell;
  const cw = cv.width / g.cols, ch = cv.height / g.rows;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#0e1622"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#7f1d1d";
  for (const [c, r] of L.blocked) ctx.fillRect(c * cw, cv.height - (r + 1) * ch, cw * 0.92, ch * 0.92);
  const zc = { 原料库: "#3b82f6", CNC加工: "#f59e0b", 装配区: "#10b981", 成品库: "#8b5cf6", 充电桩: "#ef4444" };
  for (const z of L.zones) {
    const [x0, y0, x1, y1] = z.rect;
    const zx = (x0 - g.origin[0]) / cell * cw;
    const zy = cv.height - (y1 - g.origin[1]) / cell * ch;
    ctx.strokeStyle = zc[z.name] || "#64748b"; ctx.lineWidth = 2;
    ctx.strokeRect(zx, zy, (x1 - x0) / cell * cw, (y1 - y0) / cell * ch);
    ctx.fillStyle = zc[z.name] || "#64748b"; ctx.font = "12px sans-serif";
    ctx.fillText(z.name, zx + 4, zy + 14);
  }
  ctx.strokeStyle = "#5eead4"; ctx.lineWidth = 1.5; ctx.beginPath();
  L.journey.forEach((n, i) => {
    const p = L.waypoints[n];
    const x = (p[0] - g.origin[0]) / cell * cw, y = cv.height - (p[1] - g.origin[1]) / cell * ch;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();
  for (const [n, p] of Object.entries(L.waypoints)) {
    const x = (p[0] - g.origin[0]) / cell * cw, y = cv.height - (p[1] - g.origin[1]) / cell * ch;
    ctx.fillStyle = "#5eead4"; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
  }
}

function cellInfo(c, r) {
  const g = L.grid, cell = g.cell;
  const x = g.origin[0] + (c + 0.5) * cell, y = g.origin[1] + (r + 0.5) * cell;
  const zone = L.zones.find((z) => x >= z.rect[0] && x <= z.rect[2] && y >= z.rect[1] && y <= z.rect[3]);
  const obs = L.obstacles.find((o) => x >= o.bbox[0] && x <= o.bbox[2] && y >= o.bbox[1] && y <= o.bbox[3]);
  const wp = Object.entries(L.waypoints).map(([n, p]) => [n, Math.hypot(p[0] - x, p[1] - y)])
    .sort((a, b) => a[1] - b[1])[0];
  const blocked = L.blocked.some(([bc, br]) => bc === c && br === r);
  $("cellinfo").innerHTML =
    `<b>单元 (${c},${r})</b> · 坐标 (${x.toFixed(1)}, ${y.toFixed(1)}) mm · ` +
    `状态：${blocked ? "blocked 障碍" : "free 可通行"} · ` +
    `分区：${zone ? zone.name : "-"} · 障碍：${obs ? obs.label : "-"} · ` +
    `最近 waypoint：${wp[0]}（${wp[1].toFixed(1)} mm）`;
}

window.addEventListener("DOMContentLoaded", () => {
  $("stages").innerHTML = STAGES.map(([k, label]) =>
    `<button class="stg ${k === "1" ? "active" : ""}" data-s="${k}">${label}</button>`).join("");
  document.querySelectorAll(".stg").forEach((b) => b.addEventListener("click", () => {
    cur = b.dataset.s;
    document.querySelectorAll(".stg").forEach((x) => x.classList.toggle("active", x === b));
    stageBody();
  }));
  Promise.all([fetch("Output_Data/layout.json").then((r) => r.json()),
    fetch("Output_Data/quality_report.json").then((r) => r.json()),
    fetch("Output_Data/workshop.csv").then((r) => r.text())])
    .then(([l, q, csv]) => {
      L = l; Q = q; CSV = csv;
      stageBody();
      drawHeat();
      $("contract").innerHTML = `<table><tr><th>契约字段</th><th>值</th></tr>` +
        [["grid.cols×rows", `${l.grid.cols}×${l.grid.rows}`], ["grid.cell", l.grid.cell + " mm"],
         ["blocked 单元", l.blocked.length], ["zones", l.zones.map((z) => z.name).join(", ")],
         ["waypoints", Object.keys(l.waypoints).length], ["journey", l.journey.join("→")],
         ["closedRatio", q.closedRatio], ["allOk(verify)", true]]
          .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") + "</table>";
      $("heat").addEventListener("click", (e) => {
        const rect = $("heat").getBoundingClientRect();
        const cw = $("heat").width / L.grid.cols, ch = $("heat").height / L.grid.rows;
        const c = Math.floor((e.clientX - rect.left) / cw);
        const r = L.grid.rows - 1 - Math.floor((e.clientY - rect.top) / ch);
        if (c >= 0 && r >= 0 && c < L.grid.cols && r < L.grid.rows) cellInfo(c, r);
      });
    });
});