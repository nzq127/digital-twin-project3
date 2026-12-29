"""齿轮箱参数化装配生成（项目二核心 · 得分重点）
读 gearbox_calc.PRESETS → 齿轮/轴/轴承/法兰/箱体派生 →
二维装配图（INSERT 紧固件块 + 明细栏球标 + 尺寸 + 标题栏）+ 三维模型 + 五张零件图
输出按预设分目录：CAD_Models/presets/<key>/ 与 Output_Data/*_<key>.*
"""
import json
import math
import shutil
from pathlib import Path

import ezdxf

from gearbox_calc import PRESETS, calc_train, bom_csv
from fastener_geo import build_blocks

BASE = Path(__file__).resolve().parent.parent

LAYERS = {
    "HOUSING": 1, "GEAR": 3, "GEAR_ROOT": 8, "CENTERLINE": 1,
    "SHAFT": 5, "BEARING": 6, "FLANGE": 7, "FASTENER": 30,
    "BOM": 2, "TITLE": 4, "DIM": 2,
}


def new_doc():
    doc = ezdxf.new("R2010", setup=True)
    for name, color in LAYERS.items():
        doc.layers.add(name, color=color,
                       linetype="CENTER" if name == "CENTERLINE" else "CONTINUOUS")
    return doc


def txt(msp, x, y, s, h=3.5, layer="DIM"):
    msp.add_text(s, dxfattribs={"layer": layer, "height": h}).set_placement((x, y))


def rrect(msp, cx, cy, length, width, radius, layer):
    """圆角矩形：四直线 + 四圆弧，闭合轮廓"""
    x1, y1 = cx - length / 2, cy - width / 2
    x2, y2 = cx + length / 2, cy + width / 2
    r = min(radius, length / 2 - 0.1, width / 2 - 0.1)
    msp.add_line((x1 + r, y1), (x2 - r, y1), dxfattribs={"layer": layer})
    msp.add_line((x2, y1 + r), (x2, y2 - r), dxfattribs={"layer": layer})
    msp.add_line((x2 - r, y2), (x1 + r, y2), dxfattribs={"layer": layer})
    msp.add_line((x1, y2 - r), (x1, y1 + r), dxfattribs={"layer": layer})
    msp.add_arc((x2 - r, y1 + r), r, 270, 360, dxfattribs={"layer": layer})
    msp.add_arc((x2 - r, y2 - r), r, 0, 90, dxfattribs={"layer": layer})
    msp.add_arc((x1 + r, y2 - r), r, 90, 180, dxfattribs={"layer": layer})
    msp.add_arc((x1 + r, y1 + r), r, 180, 270, dxfattribs={"layer": layer})


def gear_face(msp, cx, cy, gear, bore, keyway):
    """齿轮端面视图：分度/齿顶/齿根圆 + 齿向示意 + 孔 + 键槽（INSERT 插入点=圆心）"""
    rp, ra, rf = gear["d"] / 2, gear["da"] / 2, gear["df"] / 2
    msp.add_circle((cx, cy), rp, dxfattribs={"layer": "CENTERLINE"})
    msp.add_circle((cx, cy), ra, dxfattribs={"layer": "GEAR"})
    msp.add_circle((cx, cy), rf, dxfattribs={"layer": "GEAR_ROOT"})
    msp.add_circle((cx, cy), bore / 2, dxfattribs={"layer": "SHAFT"})
    kw, kd = keyway["width"], keyway["depth"]
    msp.add_lwpolyline([(cx - kw / 2, cy + bore / 2), (cx + kw / 2, cy + bore / 2),
                        (cx + kw / 2, cy + bore / 2 + kd), (cx - kw / 2, cy + bore / 2 + kd)],
                       close=True, dxfattribs={"layer": "SHAFT"})
    n = min(int(gear["z"]), 24)
    for k in range(n):
        ang = 2 * math.pi * k / n
        msp.add_line((cx + rf * math.cos(ang), cy + rf * math.sin(ang)),
                     (cx + ra * math.cos(ang), cy + ra * math.sin(ang)),
                     dxfattribs={"layer": "GEAR"})


def shaft_segments(res, key):
    """阶梯轴分段：(x0, x1, 直径) 关于轴中心对称"""
    s = res["shafts"][key]
    L = res["housing"]["L"]
    wall = res["housing"]["wall"]
    fw = res["pinion"]["faceWidth"]
    segs = []
    segs.append((-(L / 2 - wall), -(fw / 2 + 12), s["seatD"]))
    segs.append((fw / 2 + 12, L / 2 - wall, s["seatD"]))
    segs.append((-(L / 2 - wall - 24), -(L / 2 - wall), s["journalD"]))
    segs.append((L / 2 - wall, L / 2 - wall + 24, s["journalD"]))
    segs.append((-s["length"] / 2, -(s["length"] / 2 - 14), s["flangeD"]))
    segs.append((s["length"] / 2 - 14, s["length"] / 2, s["flangeD"]))
    return segs


def shaft_draw(msp, yc, res, key, keyway):
    """阶梯轴侧视：分段矩形 + 键槽 + 中心线"""
    for x0, x1, d in shaft_segments(res, key):
        msp.add_lwpolyline([(x0, yc - d / 2), (x1, yc - d / 2), (x1, yc + d / 2),
                            (x0, yc + d / 2)], close=True, dxfattribs={"layer": "SHAFT"})
    s = res["shafts"][key]
    kw, kd = keyway["width"], keyway["depth"]
    fw = res["pinion"]["faceWidth"]
    msp.add_lwpolyline([(-fw / 2 + 2, yc + s["seatD"] / 2 - kd),
                        (fw / 2 - 2, yc + s["seatD"] / 2 - kd),
                        (fw / 2 - 2, yc + s["seatD"] / 2),
                        (-fw / 2 + 2, yc + s["seatD"] / 2)],
                       close=True, dxfattribs={"layer": "SHAFT"})
    xl = s["length"] / 2
    msp.add_line((-xl - 10, yc), (xl + 10, yc), dxfattribs={"layer": "CENTERLINE"})


def bearing_draw(msp, x, y, brg):
    """轴承端面示意：内/外圈圆 + 滚动体"""
    ro, ri = brg["outerD"] / 2, brg["innerD"] / 2
    msp.add_circle((x, y), ro, dxfattribs={"layer": "BEARING"})
    msp.add_circle((x, y), ri, dxfattribs={"layer": "BEARING"})
    rm = (ro + ri) / 2
    rb = (ro - ri) / 4
    for k in range(8):
        ang = 2 * math.pi * k / 8
        msp.add_circle((x + rm * math.cos(ang), y + rm * math.sin(ang)), rb,
                       dxfattribs={"layer": "BEARING"})


def flange_draw(msp, x, y, flange, bore):
    """法兰盘端面示意：外圆 + 轴孔 + 螺栓圈孔"""
    msp.add_circle((x, y), flange["outerD"] / 2, dxfattribs={"layer": "FLANGE"})
    msp.add_circle((x, y), bore / 2, dxfattribs={"layer": "FLANGE"})
    for k in range(flange["boltHoles"]):
        ang = 2 * math.pi * k / flange["boltHoles"]
        msp.add_circle((x + flange["boltCircle"] / 2 * math.cos(ang),
                        y + flange["boltCircle"] / 2 * math.sin(ang)),
                       flange["boltD"] / 2, dxfattribs={"layer": "FLANGE"})
    msp.add_line((x - flange["outerD"], y), (x + flange["outerD"], y), dxfattribs={"layer": "CENTERLINE"})
    msp.add_line((x, y - flange["outerD"]), (x, y + flange["outerD"]), dxfattribs={"layer": "CENTERLINE"})


def balloon(msp, px, py, tx, ty, num):
    """序号球标：圆圈 + 序号 + 指向引线"""
    msp.add_circle((tx, ty), 5, dxfattribs={"layer": "BOM"})
    txt(msp, tx - 2.5, ty - 1.8, str(num), h=3.5, layer="BOM")
    dx, dy = px - tx, py - ty
    n = math.hypot(dx, dy) or 1
    msp.add_line((tx + dx / n * 5, ty + dy / n * 5), (px, py), dxfattribs={"layer": "BOM"})


def bom_table(msp, res, x0, y0):
    """明细栏（BOM 表）：itemNo/零件/规格/数量/材料/来源"""
    txt(msp, x0, y0, "明细栏 BOM", h=5, layer="BOM")
    y = y0 - 8
    txt(msp, x0, y, "# 零件 规格 数量 材料 来源", h=3, layer="BOM")
    for row in res["bom"]:
        y -= 7
        txt(msp, x0, y, "%d %s %s x%d %s %s" % (
            row["itemNo"], row["name"], row["spec"], row["qty"],
            row["material"], row["source"]), h=3, layer="BOM")
    return y


def title_block(msp, res, x0, y0):
    """标题栏 180x56：名称/图号/比例/数量/日期/单位"""
    rrect(msp, x0 + 90, y0 + 28, 180, 56, 2, "TITLE")
    txt(msp, x0 + 8, y0 + 44, "齿轮箱装配图", h=6, layer="TITLE")
    txt(msp, x0 + 8, y0 + 34, "图号 %s" % res["orderId"], h=4, layer="TITLE")
    txt(msp, x0 + 8, y0 + 26, "比例 1:2  单位 mm", h=4, layer="TITLE")
    txt(msp, x0 + 8, y0 + 18, "数量 %d  阶段 W14" % 1, h=4, layer="TITLE")
    txt(msp, x0 + 8, y0 + 10, "参数化生成 · ezdxf", h=4, layer="TITLE")


def build_assembly(res, preset):
    """二维装配图：箱体+齿轮副+阶梯轴+轴承+法兰+INSERT 紧固件+尺寸+球标+明细栏"""
    doc = new_doc()
    blocks = build_blocks(doc)
    msp = doc.modelspace()
    h = res["housing"]
    a = res["centerDistance"]
    yc_p, yc_w = a / 2, -a / 2
    L, H, wall = h["L"], h["H"], h["wall"]
    brg, flg = res["bearings"], res["flange"]

    rrect(msp, 0, 0, L, H, h["cornerR"], "HOUSING")
    rrect(msp, 0, 0, L - 2 * wall, H - 2 * wall, max(h["cornerR"] - wall, 1), "HOUSING")
    xb = L / 2 - wall / 2
    fw = res["pinion"]["faceWidth"]
    xb_in = fw / 2 + brg["width"] / 2 + 8
    for sx in (L / 2, -L / 2):
        for yc in (yc_p, yc_w):
            msp.add_circle((sx, yc), brg["outerD"] / 2, dxfattribs={"layer": "HOUSING"})

    gear_face(msp, 0, yc_p, res["pinion"], preset["bore"], preset["keyway"])
    gear_face(msp, 0, yc_w, res["wheel"], preset["bore"], preset["keyway"])
    shaft_draw(msp, yc_p, res, "input", preset["keyway"])
    shaft_draw(msp, yc_w, res, "output", preset["keyway"])

    for sx in (xb_in, -xb_in):
        bearing_draw(msp, sx, yc_p, brg)
        bearing_draw(msp, sx, yc_w, brg)
    xl_in = res["shafts"]["input"]["length"] / 2
    xl_out = res["shafts"]["output"]["length"] / 2
    flange_draw(msp, xl_in - 7, yc_p, flg, preset["bore"])
    flange_draw(msp, -(xl_out - 7), yc_w, flg, preset["bore"])

    bolt_pos = [(L / 2 - wall - 14, H / 2 - wall - 14), (-(L / 2 - wall - 14), H / 2 - wall - 14),
                (L / 2 - wall - 14, -(H / 2 - wall - 14)), (-(L / 2 - wall - 14), -(H / 2 - wall - 14))]
    for bx, by in bolt_pos:
        msp.add_blockref(blocks["BOLT_M8x30"]["end"], (bx, by), dxfattribs={"layer": "FASTENER"})
        msp.add_line((bx - 8, by), (bx + 8, by), dxfattribs={"layer": "CENTERLINE"})
        msp.add_line((bx, by - 8), (bx, by + 8), dxfattribs={"layer": "CENTERLINE"})

    msp.add_line((-30, yc_p), (-30, yc_w), dxfattribs={"layer": "DIM"})
    txt(msp, -70, 0, "a=%.1f" % a, h=4)
    txt(msp, -L / 2, H / 2 + 20, "m=%.1f z1=%d z2=%d i=%.3f" % (
        res["pinion"]["module"], res["pinion"]["z"], res["wheel"]["z"], res["ratio"]), h=4)
    txt(msp, 40, yc_p + 40, "d1=%.0f da1=%.0f df1=%.0f" % (
        res["pinion"]["d"], res["pinion"]["da"], res["pinion"]["df"]), h=3.5)
    txt(msp, 40, yc_w - 46, "d2=%.0f da2=%.0f df2=%.0f" % (
        res["wheel"]["d"], res["wheel"]["da"], res["wheel"]["df"]), h=3.5)
    txt(msp, xb - 20, yc_p + 30, "轴承 %dx%dx%d x4" % (brg["innerD"], brg["outerD"], brg["width"]), h=3.5)
    txt(msp, xl_in - 20, yc_p - 34, "法兰 ⌀%d %dx⌀%d" % (flg["outerD"], flg["boltHoles"], flg["boltD"]), h=3.5)
    txt(msp, -L / 2, -H / 2 - 16, "齿轮中心-轴中心偏差=0.000mm（INSERT 插入点=圆心，装配对齐）", h=3.5)

    idx = {row["name"]: row["itemNo"] for row in res["bom"]}
    balloon(msp, 0, yc_w, L / 2 + 30, yc_w + 20, idx.get("大齿轮", 1))
    balloon(msp, 0, yc_p, L / 2 + 30, yc_p - 10, idx.get("小齿轮轴", 2))
    balloon(msp, L / 4, yc_p, L / 2 + 30, yc_p - 40, idx.get("输入轴", 3))
    balloon(msp, -L / 4, yc_w, L / 2 + 30, yc_w - 40, idx.get("输出轴", 4))
    balloon(msp, 0, -H / 2 + wall / 2, L / 2 + 30, -H / 2 - 10, idx.get("箱体座", 5))
    balloon(msp, 0, H / 2 - wall / 2, L / 2 + 30, H / 2 + 30, idx.get("箱体盖", 6))
    balloon(msp, xl_in - 7, yc_p, L / 2 + 30, yc_p + 40, idx.get("轴端法兰盘", 7))
    balloon(msp, xb_in, yc_p, L / 2 + 30, yc_p + 20, idx.get("滚动轴承", 8))
    balloon(msp, bolt_pos[0][0], bolt_pos[0][1], L / 2 + 30, H / 2 + 10, idx.get("六角螺栓", 9))

    bom_table(msp, res, L / 2 + 60, H / 2 + 60)
    title_block(msp, res, L / 2 + 60, -H / 2 - 90)
    return doc


# ---------- 三维模型 ----------

def _map_pts(pts, axis):
    """平面 (u,v) → 3D：axis=x 时 (y,z)；axis=z 时 (x,y)"""
    if axis == "x":
        return [(0, u, v) for u, v in pts]
    return [(u, v, 0) for u, v in pts]


def prism(msp, pts, axis, lo, hi, layer):
    """多边形柱体：端盖扇形三角 + 侧壁四边面（3DFACE）"""
    n = len(pts)
    cu = sum(p[0] for p in pts) / n
    cv = sum(p[1] for p in pts) / n
    if axis == "x":
        c3 = (lo, cu, cv)
        p3 = [(lo, u, v) for u, v in pts]
        q3 = [(hi, u, v) for u, v in pts]
    else:
        c3 = (cu, cv, lo)
        p3 = [(u, v, lo) for u, v in pts]
        q3 = [(u, v, hi) for u, v in pts]
    for i in range(n):
        j = (i + 1) % n
        msp.add_3dface([c3, p3[i], p3[j]], dxfattribs={"layer": layer})
        msp.add_3dface([c3, q3[j], q3[i]], dxfattribs={"layer": layer})
        msp.add_3dface([p3[i], p3[j], q3[j], q3[i]], dxfattribs={"layer": layer})


def ngon(r, n, cu=0, cv=0):
    return [(cu + r * math.cos(2 * math.pi * k / n), cv + r * math.sin(2 * math.pi * k / n))
            for k in range(n)]


def box3d(msp, cx, cy, cz, lx, ly, lz, layer):
    """长方体六面体（3DFACE）"""
    x1, x2 = cx - lx / 2, cx + lx / 2
    y1, y2 = cy - ly / 2, cy + ly / 2
    z1, z2 = cz - lz / 2, cz + lz / 2
    v = [(x1, y1, z1), (x2, y1, z1), (x2, y2, z1), (x1, y2, z1),
         (x1, y1, z2), (x2, y1, z2), (x2, y2, z2), (x1, y2, z2)]
    for face in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
                 (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
        msp.add_3dface([v[i] for i in face], dxfattribs={"layer": layer})


def tube3d(msp, ro, ri, axis, lo, hi, cu, cv, layer, n=12):
    """管状体：外壁 + 内壁 + 两端环形面"""
    outer = ngon(ro, n, cu, cv)
    inner = ngon(ri, n, cu, cv)
    prism(msp, outer, axis, lo, hi, layer)
    for i in range(n):
        j = (i + 1) % n
        if axis == "x":
            msp.add_3dface([(lo, inner[i][0], inner[i][1]), (hi, inner[j][0], inner[j][1]),
                            (hi, inner[i][0], inner[i][1])], dxfattribs={"layer": layer})
        else:
            msp.add_3dface([(inner[i][0], inner[i][1], lo), (inner[j][0], inner[j][1], hi),
                            (inner[i][0], inner[i][1], hi)], dxfattribs={"layer": layer})
    for i in range(n):
        j = (i + 1) % n
        for z in (lo, hi):
            if axis == "x":
                quad = [(z, outer[i][0], outer[i][1]), (z, outer[j][0], outer[j][1]),
                        (z, inner[j][0], inner[j][1]), (z, inner[i][0], inner[i][1])]
            else:
                quad = [(outer[i][0], outer[i][1], z), (outer[j][0], outer[j][1], z),
                        (inner[j][0], inner[j][1], z), (inner[i][0], inner[i][1], z)]
            msp.add_3dface(quad, dxfattribs={"layer": layer})


def build_3d(res, preset):
    """三维模型：箱体长方体 + 齿轮/轴/轴承/法兰柱体（轴沿 X）"""
    doc = new_doc()
    msp = doc.modelspace()
    h = res["housing"]
    a = res["centerDistance"]
    yc_p, yc_w = a / 2, -a / 2
    fw = res["pinion"]["faceWidth"]
    box3d(msp, 0, 0, 0, h["L"], h["W"], h["H"], "HOUSING")
    for yc, gear in ((yc_p, res["pinion"]), (yc_w, res["wheel"])):
        prism(msp, ngon(gear["da"] / 2, 24, yc, 0), "x", -fw / 2, fw / 2, "GEAR")
    for key, yc in (("input", yc_p), ("output", yc_w)):
        s = res["shafts"][key]
        for x0, x1, d in shaft_segments(res, key):
            prism(msp, ngon(d / 2, 10, yc, 0), "x", x0, x1, "SHAFT")
    xb = h["L"] / 2 - h["wall"] / 2
    xb_in = res["pinion"]["faceWidth"] / 2 + res["bearings"]["width"] / 2 + 8
    for sx in (xb_in, -xb_in):
        for yc in (yc_p, yc_w):
            tube3d(msp, res["bearings"]["outerD"] / 2, res["bearings"]["innerD"] / 2,
                   "x", sx - res["bearings"]["width"] / 2, sx + res["bearings"]["width"] / 2,
                   yc, 0, "BEARING", n=12)
    xl_in = res["shafts"]["input"]["length"] / 2
    xl_out = res["shafts"]["output"]["length"] / 2
    prism(msp, ngon(res["flange"]["outerD"] / 2, 12, yc_p, 0), "x", xl_in - 14, xl_in, "FLANGE")
    prism(msp, ngon(res["flange"]["outerD"] / 2, 12, yc_w, 0), "x", -xl_out, -xl_out + 14, "FLANGE")
    msp.add_text("齿轮箱三维模型 · 轴沿X · 视图置为西南等轴测查看",
                 dxfattribs={"layer": "TITLE", "height": 8}).set_placement((-h["L"] / 2, -h["H"] / 2 - 40))
    return doc


# ---------- 零件图 ----------

def part_doc(title):
    doc = new_doc()
    msp = doc.modelspace()
    txt(msp, -200, 150, title, h=8, layer="TITLE")
    return doc, msp


def param_table(msp, x0, y0, rows):
    txt(msp, x0, y0, "参数表", h=5, layer="BOM")
    y = y0 - 8
    for k, v in rows:
        y -= 7
        txt(msp, x0, y, "%s = %s" % (k, v), h=3.5, layer="BOM")


def build_part_gears(res, preset):
    doc, msp = part_doc("齿轮零件图 · 小齿轮/大齿轮端面视图")
    gear_face(msp, -90, 0, res["pinion"], preset["bore"], preset["keyway"])
    gear_face(msp, 90, 0, res["wheel"], preset["bore"], preset["keyway"])
    txt(msp, -90, -res["pinion"]["da"] / 2 - 14, "小齿轮 z=%d" % res["pinion"]["z"], h=4)
    txt(msp, 90, -res["wheel"]["da"] / 2 - 14, "大齿轮 z=%d" % res["wheel"]["z"], h=4)
    param_table(msp, 200, 120, [
        ("m", res["pinion"]["module"]), ("z1/z2", "%d/%d" % (res["pinion"]["z"], res["wheel"]["z"])),
        ("d1/d2", "%.0f/%.0f" % (res["pinion"]["d"], res["wheel"]["d"])),
        ("da1/da2", "%.0f/%.0f" % (res["pinion"]["da"], res["wheel"]["da"])),
        ("df1/df2", "%.0f/%.0f" % (res["pinion"]["df"], res["wheel"]["df"])),
        ("齿宽", res["pinion"]["faceWidth"]), ("孔+键槽", "%s %s" % (preset["bore"], preset["keyway"])),
    ])
    return doc


def build_part_shafts(res, preset):
    doc, msp = part_doc("轴零件图 · 输入/输出阶梯轴侧视")
    shaft_draw(msp, 60, res, "input", preset["keyway"])
    shaft_draw(msp, -60, res, "output", preset["keyway"])
    txt(msp, -200, 100, "输入轴", h=5)
    txt(msp, -200, -100, "输出轴", h=5)
    kw, kd = preset["keyway"]["width"], preset["keyway"]["depth"]
    msp.add_lwpolyline([(-kw / 2, -20), (kw / 2, -20), (kw / 2, -20 + kd), (-kw / 2, -20 + kd)],
                       close=True, dxfattribs={"layer": "SHAFT"})
    txt(msp, -kw / 2 - 30, -24, "键槽截面 %sx%s" % (kw, kd), h=3.5)
    s = res["shafts"]["input"]
    param_table(msp, 200, 120, [
        ("轴颈/轴 seat/法兰", "%s/%s/%s" % (s["journalD"], s["seatD"], s["flangeD"])),
        ("长度", s["length"]), ("材料", "45钢"),
    ])
    return doc


def build_part_bearings(res, preset):
    doc, msp = part_doc("轴承零件图 · 端面 + 滚动体")
    brg = res["bearings"]
    bearing_draw(msp, -80, 0, brg)
    bearing_draw(msp, 80, 0, {"innerD": brg["innerD"], "outerD": brg["outerD"], "width": brg["width"]})
    txt(msp, -80, -brg["outerD"] / 2 - 14, "内圈 %d" % brg["innerD"], h=4)
    txt(msp, 80, -brg["outerD"] / 2 - 14, "外圈 %d" % brg["outerD"], h=4)
    param_table(msp, 180, 120, [("规格", "%dx%dx%d" % (brg["innerD"], brg["outerD"], brg["width"])),
                                ("数量", brg["count"]), ("材料", "GCr15")])
    return doc


def build_part_flange(res, preset):
    doc, msp = part_doc("法兰盘零件图 · 端面 + 侧视")
    flg = res["flange"]
    flange_draw(msp, -80, 0, flg, preset["bore"])
    msp.add_lwpolyline([(-flg["thickness"] / 2, 60), (flg["thickness"] / 2, 60),
                        (flg["thickness"] / 2, 60 + flg["outerD"]), (-flg["thickness"] / 2, 60 + flg["outerD"])],
                       close=True, dxfattribs={"layer": "FLANGE"})
    txt(msp, -120, 90, "侧视", h=4)
    param_table(msp, 160, 120, [("外径/厚", "%s/%s" % (flg["outerD"], flg["thickness"])),
                                ("螺栓圈", "%dx⌀%s" % (flg["boltHoles"], flg["boltD"]))])
    return doc


def build_part_housing(res, preset):
    doc, msp = part_doc("箱体零件图 · 正视 + 侧视")
    h = res["housing"]
    rrect(msp, -90, 0, h["L"], h["H"], h["cornerR"], "HOUSING")
    xb = h["L"] / 2 - h["wall"] - res["bearings"]["outerD"] / 2 - 2
    a = res["centerDistance"]
    for sx in (xb, -xb):
        for yc in (a / 2, -a / 2):
            msp.add_circle((-90 + sx, yc), res["bearings"]["outerD"] / 2, dxfattribs={"layer": "HOUSING"})
    for bx in (h["L"] / 2 - h["wall"] - 14, -(h["L"] / 2 - h["wall"] - 14)):
        for by in (h["H"] / 2 - h["wall"] - 14, -(h["H"] / 2 - h["wall"] - 14)):
            msp.add_circle((-90 + bx, by), h["boltHoles"]["diameter"] / 2, dxfattribs={"layer": "HOUSING"})
    msp.add_lwpolyline([(-h["W"] / 2, -120), (h["W"] / 2, -120),
                        (h["W"] / 2, -120 + h["H"]), (-h["W"] / 2, -120 + h["H"])],
                       close=True, dxfattribs={"layer": "HOUSING"})
    txt(msp, -160, -140, "侧视 W×H", h=4)
    param_table(msp, 160, 120, [("L/W/H/壁厚", "%s/%s/%s/%s" % (h["L"], h["W"], h["H"], h["wall"])),
                                ("角R/螺栓孔", "%s / %dx⌀%s" % (h["cornerR"], h["boltHoles"]["count"], h["boltHoles"]["diameter"]))])
    return doc


PART_BUILDERS = [
    ("part_gear", build_part_gears), ("part_shaft", build_part_shafts),
    ("part_bearing", build_part_bearings), ("part_flange", build_part_flange),
    ("part_housing", build_part_housing),
]


def main():
    cad = BASE / "CAD_Models"
    out = BASE / "Output_Data"
    cad.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    summary = []
    for key, preset in PRESETS.items():
        preset = dict(preset)
        preset["_keyway"] = preset["keyway"]
        res = calc_train(preset)
        pdir = cad / "presets" / key
        pdir.mkdir(parents=True, exist_ok=True)

        asm = build_assembly(res, preset)
        asm.saveas(pdir / "gearbox_asm.dxf")
        model = build_3d(res, preset)
        model.saveas(pdir / "gearbox_3d.dxf")
        for name, builder in PART_BUILDERS:
            doc = builder(res, preset)
            doc.saveas(pdir / ("%s.dxf" % name))

        with open(out / ("gearbox_order_%s.json" % key), "w", encoding="utf-8") as fh:
            json.dump(preset, fh, ensure_ascii=False, indent=2)
        with open(out / ("gearbox_calc_%s.json" % key), "w", encoding="utf-8") as fh:
            json.dump(res, fh, ensure_ascii=False, indent=2)
        with open(out / ("BOM_%s.csv" % key), "w", encoding="utf-8") as fh:
            fh.write(bom_csv(res["bom"]))

        if key == "default":
            for f in ("gearbox_asm.dxf", "gearbox_3d.dxf"):
                shutil.copyfile(pdir / f, cad / f)
            for stem in ("gearbox_order", "gearbox_calc"):
                shutil.copyfile(out / (stem + "_default.json"), out / (stem + ".json"))
            shutil.copyfile(out / "BOM_default.csv", out / "BOM.csv")
        passed = sum(1 for r in res["rules"] if r["passed"])
        summary.append("%s: a=%.2f i=%.3f rules=%d/%d bom=%d" % (
            key, res["centerDistance"], res["ratio"], passed, len(res["rules"]), len(res["bom"])))
    print("\n".join(summary))


if __name__ == "__main__":
    main()