/* CAD 弹层模块：点击铭牌 → 弹出对应 2D/3D CAD 图（SVG 预览 + DXF 下载，AutoCAD 可打开） */
const PKG_WORKSHOP = {
  two: [{ label: "车间布局图", svg: "CAD_Models/render/workshop.svg", dxf: "CAD_Models/workshop.dxf" }],
  three: [{ label: "车间三维模型", svg: "CAD_Models/render/workshop_3d.svg", dxf: "CAD_Models/workshop_3d.dxf" }],
};
/* 工位铭牌 → 该工位工作对应的标准 CAD 图（2D 零件/工艺图 + 3D 三视图） */
const PKG_BASE = {
  滚齿机: { two: [{ label: "齿轮副加工图", svg: "CAD_Models/render/hob_gear_part.svg", dxf: "CAD_Models/hob_gear_part.dxf" }],
    three: [{ label: "齿轮副三视图", svg: "CAD_Models/render/hob_gear_3view.svg", dxf: "CAD_Models/hob_gear_3view.dxf" }] },
  CNC: { two: [{ label: "阶梯轴与箱体零件图", svg: "CAD_Models/render/cnc_part.svg", dxf: "CAD_Models/cnc_part.dxf" }],
    three: [{ label: "轴+箱体三视图", svg: "CAD_Models/render/cnc_3view.svg", dxf: "CAD_Models/cnc_3view.dxf" }] },
  质检台: { two: [{ label: "检验工序卡", svg: "CAD_Models/render/qc_sheet.svg", dxf: "CAD_Models/qc_sheet.dxf" }], three: [] },
  领料台: { two: [{ label: "标准件零件图", svg: "CAD_Models/render/pick_part.svg", dxf: "CAD_Models/pick_part.dxf" }],
    three: [{ label: "标准件三视图", svg: "CAD_Models/render/pick_3view.svg", dxf: "CAD_Models/pick_3view.dxf" }] },
  装配台: { two: [{ label: "齿轮箱装配图", svg: "CAD_Models/render/asm_part.svg", dxf: "CAD_Models/asm_part.dxf" }],
    three: [{ label: "齿轮箱三维模型", svg: "CAD_Models/render/presets/default/gearbox_3d.svg", dxf: "CAD_Models/presets/default/gearbox_3d.dxf" }] },
  成品库: { two: [{ label: "货架布局与成品", svg: "CAD_Models/render/store_sheet.svg", dxf: "CAD_Models/store_sheet.dxf" }],
    three: [{ label: "成品货架三视图", svg: "CAD_Models/render/store_3view.svg", dxf: "CAD_Models/store_3view.dxf" }] },
  充电桩: { two: [{ label: "充电桩布置图", svg: "CAD_Models/render/charge_sheet.svg", dxf: "CAD_Models/charge_sheet.dxf" }],
    three: [{ label: "充电桩三视图", svg: "CAD_Models/render/charge_3view.svg", dxf: "CAD_Models/charge_3view.dxf" }] },
  "MES 订单源": { two: [{ label: "订单参数表", svg: "CAD_Models/render/mes_sheet.svg", dxf: "CAD_Models/mes_sheet.dxf" }], three: [] },
  "MQTT Broker": { two: [{ label: "星形拓扑与主题", svg: "CAD_Models/render/mqtt_sheet.svg", dxf: "CAD_Models/mqtt_sheet.dxf" }], three: [] },
  仪表板: { two: [{ label: "KPI 面板布局", svg: "CAD_Models/render/dash_sheet.svg", dxf: "CAD_Models/dash_sheet.dxf" }], three: [] },
};
const PKG_RAW = { two: [{ label: "原料架布局", svg: "CAD_Models/render/raw_sheet.svg", dxf: "CAD_Models/raw_sheet.dxf" }],
  three: [{ label: "原料架三视图", svg: "CAD_Models/render/raw_3view.svg", dxf: "CAD_Models/raw_3view.dxf" }] };
const PKG_STATIONS = Object.assign({}, PKG_BASE, {
  原料库: PKG_RAW, 取料_原料库: PKG_RAW,
  CNC加工: PKG_BASE.CNC, 上料_CNC: PKG_BASE.CNC, 加工_CNC: PKG_BASE.CNC,
  CNC_01: PKG_BASE.CNC, CNC_02: PKG_BASE.CNC, CNC_03: PKG_BASE.CNC,
  装配区: PKG_BASE.装配台, 合装_装配区: PKG_BASE.装配台,
  成品库: PKG_BASE.成品库, 入库_成品库: PKG_BASE.成品库,
  充电桩: PKG_BASE.充电桩, 充电_充电桩: PKG_BASE.充电桩,
});

function openCadPopup(title, pkg) {
  const p = pkg || PKG_STATIONS[title] || PKG_WORKSHOP;
  let box = document.getElementById("cadpop");
  if (!box) {
    const st = document.createElement("style");
    st.textContent = `
    #cadpop { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center;
      justify-content: center; background: rgba(4,8,16,.75); }
    #cadpop .win { width: min(860px, 92vw); max-height: 86vh; overflow: auto;
      background: #101826; border: 1px solid #2f4157; border-radius: 12px; padding: 14px; }
    #cadpop .hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    #cadpop .hd b { font-size: 15px; color: #5eead4; }
    #cadpop .tabs { display: flex; gap: 8px; margin-bottom: 10px; }
    #cadpop .tabs button { background: #16202b; color: #e6edf7; border: 1px solid #2f4157;
      border-radius: 6px; padding: 5px 12px; cursor: pointer; font-size: 12.5px; }
    #cadpop .tabs button.on { background: #2f81f7; border-color: #2f81f7; }
    #cadpop .item { margin-bottom: 10px; }
    #cadpop .item img { width: 100%; background: #fff; border-radius: 8px; }
    #cadpop .item a { display: inline-block; margin-top: 6px; background: #5eead4; color: #04131a;
      text-decoration: none; padding: 5px 10px; border-radius: 6px; font-size: 12px; }
    #cadpop .close { background: #da3633; color: #fff; border: none; border-radius: 6px;
      padding: 5px 12px; cursor: pointer; }`;
    document.head.appendChild(st);
    box = document.createElement("div");
    box.id = "cadpop";
    document.body.appendChild(box);
  }
  let tab = "two";
  const render = () => {
    const list = p[tab];
    box.innerHTML = `<div class="win">
      <div class="hd"><b>${title} · CAD 图纸</b><button class="close" id="cadclose">关闭</button></div>
      <div class="tabs">
        <button data-t="two" class="${tab === "two" ? "on" : ""}">2D 图（${p.two.length}）</button>
        ${p.three.length ? `<button data-t="three" class="${tab === "three" ? "on" : ""}">3D 图（${p.three.length}）</button>` : ""}
      </div>
      ${list.map((it) => `<div class="item"><img src="${it.svg}" alt="${it.label}">
        <a href="${it.dxf}" download="${it.dxf.split("/").pop()}">下载 ${it.dxf.split("/").pop()}（AutoCAD 打开）</a></div>`).join("")}
    </div>`;
    box.querySelectorAll(".tabs button").forEach((b) =>
      b.addEventListener("click", () => { tab = b.dataset.t; render(); }));
    box.querySelector("#cadclose").addEventListener("click", () => { box.style.display = "none"; });
  };
  box.style.display = "flex";
  render();
}