"""车间三维 DXF 生成：分区薄板体 + 设备/障碍实体 +  waypoint 标记（3DFACE）
供 G2-G5 铭牌弹层的 3D 图下载与 AutoCAD 打开。
"""
from pathlib import Path

import ezdxf

from generate_workshop import ZONES, OBSTACLES, WAYPOINTS

BASE = Path(__file__).resolve().parent.parent


def box3d(msp, x1, y1, z1, x2, y2, z2, layer):
    v = [(x1, y1, z1), (x2, y1, z1), (x2, y2, z1), (x1, y2, z1),
         (x1, y1, z2), (x2, y1, z2), (x2, y2, z2), (x1, y2, z2)]
    for face in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                 (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
        msp.add_3dface([v[i] for i in face], dxfattribs={"layer": layer})


def main():
    doc = ezdxf.new("R2010", setup=True)
    for name, color in {"ZONE": 4, "CNC": 6, "WAREHOUSE": 3, "ASSEMBLY": 30,
                        "CHARGE": 2, "WAYPOINT": 1, "OBSTACLE": 8}.items():
        doc.layers.add(name, color=color)
    msp = doc.modelspace()
    for name, x0, y0, x1, y1, layer in ZONES:
        box3d(msp, x0, y0, 0, x1, y1, 2, layer)
    for name, x0, y0, x1, y1, layer in OBSTACLES:
        box3d(msp, x0, y0, 0, x1, y1, 20, layer)
    for name, (x, y) in WAYPOINTS.items():
        box3d(msp, x - 6, y - 6, 0, x + 6, y + 6, 4, "WAYPOINT")
    msp.add_text("车间三维模型 · 西南等轴测查看", dxfattribs={"layer": "ZONE", "height": 18}).set_placement((-400, 220))
    cad = BASE / "CAD_Models"
    doc.saveas(cad / "workshop_3d.dxf")
    print("workshop_3d.dxf 已生成")


if __name__ == "__main__":
    main()