/* CAD 弹层模块：点击铭牌 → 弹出对应 2D/3D CAD 图（SVG 预览 + DXF 下载，AutoCAD 可打开） */
const PKG_WORKSHOP = {
  two: [{ label: "车间布局图", svg: "CAD_Models/render/workshop.svg", dxf: "CAD_Models/workshop.dxf" }],
  three: [{ label: "车间三维模型", svg: "CAD_Models/render/workshop_3d.svg", dxf: "CAD_Models/workshop_3d.dxf" }],
};
const PKG_GEARBOX = {
  two: [
    { label: "装配图", svg: "CAD_Models/render/presets/default/gearbox_asm.svg", dxf: "CAD_Models/presets/default/gearbox_asm.dxf" },
    { label: "齿轮零件图", svg: "CAD_Models/render/presets/default/part_gear.svg", dxf: "CAD_Models/presets/default/part_gear.dxf" },
    { label: "轴零件图", svg: "CAD_Models/render/presets/default/part_shaft.svg", dxf: "CAD_Models/presets/default/part_shaft.dxf" },
    { label: "箱体零件图", svg: "CAD_Models/render/presets/default/part_housing.svg", dxf: "CAD_Models/presets/default/part_housing.dxf" },
  ],
  three: [{ label: "齿轮箱三维模型", svg: "CAD_Models/render/presets/default/gearbox_3d.svg", dxf: "CAD_Models/presets/default/gearbox_3d.dxf" }],
};

function openCadPopup(title, pkg) {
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
    const list = pkg[tab];
    box.innerHTML = `<div class="win">
      <div class="hd"><b>${title} · CAD 图纸</b><button class="close" id="cadclose">关闭</button></div>
      <div class="tabs">
        <button data-t="two" class="${tab === "two" ? "on" : ""}">2D 图（${pkg.two.length}）</button>
        <button data-t="three" class="${tab === "three" ? "on" : ""}">3D 图（${pkg.three.length}）</button>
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