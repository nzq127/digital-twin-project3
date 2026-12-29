"""车间布局 DXF 生成（项目三）
分区：原料库/CNC加工/装配区/成品库/充电桩 + 障碍柱 + 命名 waypoints
闭合矩形轮廓供 extract_layout.py 栅格化；坐标即 layout.json 契约来源。
"""
from pathlib import Path

import ezdxf

BASE = Path(__file__).resolve().parent.parent

LAYERS = {"ZONE": 4, "CNC": 6, "WAREHOUSE": 3, "ASSEMBLY": 30,
          "CHARGE": 2, "WAYPOINT": 1, "OBSTACLE": 8, "ANNOT": 7}

# 分区矩形：(名称, x0, y0, x1, y1, 图层) —— 分区统一 ZONE 层，障碍走设备层
ZONES = [
    ("原料库", -400, -150, -200, 150, "ZONE"),
    ("CNC加工", -120, -150, 120, 150, "ZONE"),
    ("装配区", 200, -150, 400, 150, "ZONE"),
    ("成品库", 480, -150, 700, 150, "ZONE"),
    ("充电桩", 760, -60, 860, 60, "ZONE"),
]

# 障碍：设备占位与柱（栅格 blocked 来源）
OBSTACLES = [
    ("CNC_01", -100, -60, -40, 20, "CNC"),
    ("CNC_02", -20, -60, 40, 20, "CNC"),
    ("CNC_03", 60, -60, 100, 20, "CNC"),
    ("货架A", -380, -120, -300, -40, "WAREHOUSE"),
    ("货架B", -280, -120, -220, -40, "WAREHOUSE"),
    ("装配台", 240, -60, 340, 40, "ASSEMBLY"),
    ("成品架", 520, -120, 640, -20, "WAREHOUSE"),
    ("柱P1", -160, 60, -140, 80, "OBSTACLE"),
    ("柱P2", 160, -80, 180, -60, "OBSTACLE"),
]

# 命名 waypoints：决策路径执行锚点（取料→上料→合装→入库→充电）
WAYPOINTS = {
    "取料_原料库": (-300, 60),
    "上料_CNC": (-80, 80),
    "加工_CNC": (0, 0),
    "合装_装配区": (290, 80),
    "入库_成品库": (580, 60),
    "充电_充电桩": (810, 0),
}


def rect(msp, x0, y0, x1, y1, layer, label=None):
    """闭合矩形轮廓（CAD 质量 = CAM 质量：闭合才可栅格化/刀路）"""
    msp.add_lwpolyline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)],
                       close=True, dxfattribs={"layer": layer})
    if label:
        msp.add_text(label, dxfattribs={"layer": "ANNOT", "height": 14}).set_placement((x0 + 6, y1 - 22))


def main():
    doc = ezdxf.new("R2010", setup=True)
    for name, color in LAYERS.items():
        doc.layers.add(name, color=color)
    msp = doc.modelspace()
    for name, x0, y0, x1, y1, layer in ZONES:
        rect(msp, x0, y0, x1, y1, layer, name)
    for name, x0, y0, x1, y1, layer in OBSTACLES:
        rect(msp, x0, y0, x1, y1, layer, name if layer in ("CNC", "ASSEMBLY") else None)
    for name, (x, y) in WAYPOINTS.items():
        msp.add_circle((x, y), 8, dxfattribs={"layer": "WAYPOINT"})
        msp.add_line((x - 14, y), (x + 14, y), dxfattribs={"layer": "WAYPOINT"})
        msp.add_line((x, y - 14), (x, y + 14), dxfattribs={"layer": "WAYPOINT"})
        msp.add_text(name, dxfattribs={"layer": "ANNOT", "height": 10}).set_placement((x + 16, y + 10))
    msp.add_text("数字孪生车间布局 · 取料→上料→加工→合装→入库→充电",
                 dxfattribs={"layer": "ANNOT", "height": 18}).set_placement((-400, 200))

    cad = BASE / "CAD_Models"
    cad.mkdir(parents=True, exist_ok=True)
    doc.saveas(cad / "workshop.dxf")
    print("workshop.dxf 已生成：zones=%d obstacles=%d waypoints=%d"
          % (len(ZONES), len(OBSTACLES), len(WAYPOINTS)))


if __name__ == "__main__":
    main()