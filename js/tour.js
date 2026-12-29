/* 共用导览模块：分步中文解说 + 每步自动执行操作 + 术语速查（让大二学生一看就懂） */
const TOUR_TERMS = {
  "MES 订单": "车间收到的生产任务单（JSON 格式），写明了模数、齿数、数量等参数",
  "DXF": "AutoCAD 的图纸文件格式，车间布局/齿轮箱图纸都用它",
  "CSV": "表格文件，把图纸里的坐标提取出来变成 computer 能算的数据",
  "栅格/blocked": "把车间切成小方格，红色格子=设备/障碍占着，AGV 不能走",
  "waypoints/journey": "取料→上料→加工→合装→入库→充电 六个打卡点及其顺序",
  "A*": "一种找最优路线/顺序的搜索算法：边探索边估算，少走弯路",
  "makespan": "全部工序干完所需的总时间，越短越好",
  "故障注入/重规划": "故意让一台机床停机，看排产重新调整后会怎样",
  "MQTT": "消息通信协议，设备之间发消息像寄快递",
  "Broker": "MQTT 的中转邮局，所有消息都经它转发",
  "telemetry/遥测": "设备主动上报的状态消息（温度、振动、工序进度）",
  "阈值/回退": "超过设定值就报警；网络断了就改用本地数据回放，演示不中断",
  "数字孪生 L2/L3": "L2=图纸+实时数据叠加（会报警）；L3=还能反向下发指令",
  "BOM": "物料清单：这台齿轮箱要用哪些零件、各几个、多重",
  "INSERT 块": "CAD 里把标准件（螺栓等）当积木插入装配图",
};

function createTour(steps, opts) {
  const o = opts || {};
  const style = document.createElement("style");
  style.textContent = `
  #tour { position: fixed; left: 10px; bottom: 10px; z-index: 9; width: 340px;
    background: rgba(10,16,28,.94); border: 1px solid ${o.border || "#2f81f7"}; border-radius: 10px;
    padding: 10px 12px; font-size: 12.5px; color: #e6edf7; }
  #tour .hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
  #tour .hd b { color: ${o.accent || "#5eead4"}; font-size: 13px; }
  #tour .cap { line-height: 1.55; min-height: 56px; }
  #tour .btns { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  #tour button { background: #16202b; color: #e6edf7; border: 1px solid #2f4157;
    border-radius: 6px; padding: 4px 10px; cursor: pointer; font-size: 12px; }
  #tour button.main { background: ${o.accent || "#2f81f7"}; color: #04131a; border-color: transparent; }
  #gloss { position: fixed; left: 10px; bottom: 150px; z-index: 9; width: 340px; max-height: 46vh;
    overflow: auto; background: rgba(10,16,28,.96); border: 1px solid ${o.border || "#2f81f7"};
    border-radius: 10px; padding: 10px 12px; font-size: 12px; display: none; }
  #gloss div { margin-bottom: 6px; }
  #gloss b { color: ${o.accent || "#5eead4"}; }
  @media (max-width: 900px) { #tour, #gloss { width: calc(100vw - 20px); } }`;
  document.head.appendChild(style);
  const box = document.createElement("div");
  box.id = "tour";
  box.innerHTML = `<div class="hd"><b id="tour-title"></b><span id="tour-no" class="muted"></span></div>
    <div class="cap" id="tour-cap"></div>
    <div class="btns">
      <button id="tour-prev">上一步</button>
      <button id="tour-next" class="main">下一步</button>
      <button id="tour-auto">自动播放</button>
      <button id="tour-gloss">术语速查</button>
      <button id="tour-close">关闭</button>
    </div>`;
  document.body.appendChild(box);
  const gloss = document.createElement("div");
  gloss.id = "gloss";
  gloss.innerHTML = Object.entries(TOUR_TERMS).map(([k, v]) => `<div><b>${k}</b>：${v}</div>`).join("");
  document.body.appendChild(gloss);
  let i = 0, auto = null;
  const show = () => {
    const s = steps[i];
    $("tour-title").textContent = s.title;
    $("tour-no").textContent = (i + 1) + " / " + steps.length;
    $("tour-cap").textContent = s.caption;
    if (s.action) s.action();
  };
  box.querySelector("#tour-next").addEventListener("click", () => { i = (i + 1) % steps.length; show(); });
  box.querySelector("#tour-prev").addEventListener("click", () => { i = (i - 1 + steps.length) % steps.length; show(); });
  box.querySelector("#tour-auto").addEventListener("click", (e) => {
    if (auto) { clearInterval(auto); auto = null; e.target.textContent = "自动播放"; return; }
    auto = setInterval(() => { i = (i + 1) % steps.length; show(); }, 7000);
    e.target.textContent = "暂停播放";
  });
  box.querySelector("#tour-gloss").addEventListener("click", () => {
    gloss.style.display = gloss.style.display === "none" ? "block" : "none";
  });
  box.querySelector("#tour-close").addEventListener("click", () => { box.style.display = "none"; gloss.style.display = "none"; });
  show();
}