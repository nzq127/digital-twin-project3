"""按工位工作内容生成标准 CAD 图（std_dxf 库：图框/标题栏/线型/尺寸/球标明细栏/三视图）
滚齿机→齿轮副加工图+齿轮三视图；CNC→轴+箱体零件图+三视图；质检台→检验工序卡；
领料台→紧固件零件图+三视图；装配台→装配图+明细栏；成品库→货架布局+三视图；
充电桩→布置图+三视图；MES→订单参数表；Broker→拓扑图；仪表板→KPI 布局。
"""
import math
from pathlib import Path

from render_dxf_svg import render
from gearbox_calc import PRESETS, calc_train
from std_dxf import (new_std_doc, frame, txt, cl, dim_h, dim_v, circle3, balloon,
                     table_bordered, gear_face, three_views_box)

BASE = Path(__file__).resolve().parent.parent
CAD = BASE / "CAD_Models"
T = calc_train(PRESETS["default"])
P = PRESETS["default"]
A = T["centerDistance"]


def save(doc, name):
    doc.saveas(CAD / name)
    svg = render(CAD / name, CAD / "render" / Path(name).with_suffix(".svg"))
    print("%s + svg (%d B)" % (name, svg))


def arrow_chevron(msp, x, y, ang):
    L, Wd = 3, 1
    ca, sa = math.cos(ang), math.sin(ang)
    msp.add_lwpolyline([(x, y), (x - L * ca + Wd * sa, y - L * sa - Wd * ca),
                        (x - L * ca - Wd * sa, y - L * sa + Wd * ca)],
                       close=True, dxfattribs={"layer": "DIM"})


# ---------- 滚齿机 ----------
def sheet_hob_gear():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "滚齿机 · 齿轮副加工图", scale="1:2", doc_no="GB-P1", material="45钢", mass="2.9")
    gear_face(msp, 70, 125, T["pinion"], P["bore"], P["keyway"], k=0.5)
    gear_face(msp, 70 + A / 2, 125, T["wheel"], P["bore"], P["keyway"], k=0.5)
    cl(msp, 45, 125, 70 + A / 2 + 45, 125)
    dim_h(msp, 70, 70 + A / 2, 70, "a=%.1f" % A, ext_from=125)
    table_bordered(msp, 195, 195, [["m", "z", "d", "da", "df", "α"],
        ["2", "24", "48", "52", "43", "20°"], ["2", "72", "144", "148", "139", "20°"]], 15)
    txt(msp, 30, 64, "技术要求：未注公差 GB/T 1804-m；滚齿精度 8 级；齿面 Ra1.6；齿顶圆da为测量基准", 3.5)
    dx, dy = 250, 90
    msp.add_circle((dx, dy), 16, dxfattribs={"layer": "OUTLINE"})
    kw, kd = P["keyway"]["width"] * 2, P["keyway"]["depth"] * 2
    msp.add_lwpolyline([(dx - kw / 2, dy + 10), (dx + kw / 2, dy + 10),
                        (dx + kw / 2, dy + 10 + kd), (dx - kw / 2, dy + 10 + kd)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    txt(msp, dx - 18, dy + 24, "键槽局部放大 2:1", 3.5, "DIM")
    dim_h(msp, dx - kw / 2, dx + kw / 2, dy + 22, "%d" % P["keyway"]["width"])
    save(doc, "hob_gear_part.dxf")


def view_hob_gear():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "齿轮副 三视图（滚齿机加工对象）", scale="1:2", doc_no="GB-P1V", material="45钢")
    ra1, ra2 = T["pinion"]["da"] / 2, T["wheel"]["da"] / 2
    fw = P["faceWidth"]
    circle3(msp, 70, 140, ra1)
    circle3(msp, 70 + ra1 + ra2 + 8, 140, ra2)
    msp.add_lwpolyline([(40, 90), (40 + 2 * ra1, 90), (40 + 2 * ra1, 90 - fw * 0.4), (40, 90 - fw * 0.4)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(40 + 2 * ra1 + 8, 90), (40 + 2 * ra1 + 8 + 2 * ra2, 90),
                        (40 + 2 * ra1 + 8 + 2 * ra2, 90 - fw * 0.4), (40 + 2 * ra1 + 8, 90 - fw * 0.4)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    txt(msp, 40, 165, "主视（端面）", 3.5, "DIM")
    txt(msp, 40, 92 - fw * 0.4 - 6, "俯视（齿宽方向）", 3.5, "DIM")
    save(doc, "hob_gear_3view.dxf")


# ---------- CNC ----------
def sheet_cnc():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "CNC · 阶梯轴与箱体零件图", scale="1:1", doc_no="GB-P2", material="45钢/HT200", mass="6.4")
    s = T["shafts"]["input"]
    y = 150
    msp.add_lwpolyline([(40, y - s["seatD"] / 2), (40 + s["length"] * 0.5, y - s["seatD"] / 2),
                        (40 + s["length"] * 0.5, y + s["seatD"] / 2), (40, y + s["seatD"] / 2)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(40 + s["length"] * 0.5, y - s["flangeD"] / 2), (40 + s["length"] * 0.62, y - s["flangeD"] / 2),
                        (40 + s["length"] * 0.62, y + s["flangeD"] / 2), (40 + s["length"] * 0.5, y + s["flangeD"] / 2)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    cl(msp, 30, y, 40 + s["length"] * 0.7, y)
    kw, kd = P["keyway"]["width"], P["keyway"]["depth"]
    msp.add_lwpolyline([(70, y + s["seatD"] / 2 - kd), (70 + kw * 4, y + s["seatD"] / 2 - kd),
                        (70 + kw * 4, y + s["seatD"] / 2), (70, y + s["seatD"] / 2)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    dim_v(msp, y - s["seatD"] / 2, y + s["seatD"] / 2, 35, "⌀%d" % s["seatD"], ext_from=40)
    dim_h(msp, 40, 40 + s["length"] * 0.5, y - 25, "%d" % (s["length"] // 2), ext_from=y)
    txt(msp, 70, y + s["seatD"] / 2 + 4, "键槽 %dx%d" % (kw, kd), 3.5, "DIM")
    h = T["housing"]
    hx, hy = 40, 60
    msp.add_lwpolyline([(hx, hy), (hx + h["L"] * 0.5, hy), (hx + h["L"] * 0.5, hy + h["H"] * 0.5), (hx, hy + h["H"] * 0.5)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    for bx in (hx + 12, hx + h["L"] * 0.5 - 12):
        for by in (hy + 12, hy + h["H"] * 0.5 - 12):
            circle3(msp, bx, by, T["bearings"]["outerD"] / 4, "OUTLINE")
    dim_h(msp, hx, hx + h["L"] * 0.5, hy - 8, "L=%d" % h["L"], ext_from=hy)
    txt(msp, 160, 150, "技术要求：轴颈⌀%djs6；轴承孔同轴度⌀0.02；Ra1.6" % s["seatD"], 3.5)
    save(doc, "cnc_part.dxf")


def view_cnc():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "阶梯轴+箱体 三视图（CNC 加工对象）", scale="1:2", doc_no="GB-P2V", material="45钢/HT200")
    s = T["shafts"]["input"]
    three_views_box(msp, 40, 150, 60, 20, 10, True)
    dim_h(msp, 40, 100, 142, "60", ext_from=150)
    dim_v(msp, 150, 170, 34, "20", ext_from=40)
    three_views_box(msp, 40, 70, 50, 35, 25, False)
    dim_h(msp, 40, 90, 62, "50", ext_from=70)
    dim_v(msp, 70, 105, 34, "35", ext_from=40)
    save(doc, "cnc_3view.dxf")


# ---------- 质检台 ----------
def sheet_qc():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "质检台 · 检验工序卡", scale="-", doc_no="GB-P3")
    table_bordered(msp, 30, 180, [
        ["部件", "检验项", "公差/要求", "器具", "记录"],
        ["齿轮", "齿圈径向跳动 Fr", "≤0.02mm", "径向跳动仪", "□合格"],
        ["齿轮", "模数/齿数核对", "m=2 z=24/72", "游标卡尺", "□合格"],
        ["轴", "轴颈圆柱度", "≤0.01mm", "千分尺", "□合格"],
        ["轴", "键槽对称度", "0.02mm", "刀口尺", "□合格"],
        ["箱体", "轴承孔同轴度", "⌀0.02mm", "心轴+百分表", "□合格"],
        ["箱体", "结合面平面度", "0.05mm", "平台+塞尺", "□合格"],
    ], 42, 8)
    save(doc, "qc_sheet.dxf")


# ---------- 领料台 ----------
def sheet_pick():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "领料台 · 标准件零件图", scale="2:1", doc_no="GB-P4", material="钢8.8/8级")
    y = 140
    msp.add_lwpolyline([(40, y - 6.5), (46, y - 6.5), (46, y + 6.5), (40, y + 6.5)], close=True,
                       dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(46, y - 4), (46 + 30, y - 4), (46 + 30, y + 4), (46, y + 4)], close=True,
                       dxfattribs={"layer": "OUTLINE"})
    for k in range(1, 6):
        msp.add_line((46 + 30 - k * 3, y - 4), (46 + 30 - k * 3, y + 4), dxfattribs={"layer": "OUTLINE"})
    cl(msp, 35, y, 82, y)
    dim_h(msp, 46, 76, y - 12, "30", ext_from=y)
    txt(msp, 40, y + 10, "螺栓 M8×30 GB/T 5783", 3.5, "DIM")
    ny = 90
    msp.add_lwpolyline([(40 + 6.5 * math.cos(math.radians(60 * k + 30)), ny + 6.5 * math.sin(math.radians(60 * k + 30)))
                        for k in range(6)], close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_circle((46.5, ny), 4, dxfattribs={"layer": "OUTLINE"})
    txt(msp, 40, ny - 12, "螺母 M8 GB/T 6170", 3.5, "DIM")
    wy = 60
    msp.add_lwpolyline([(40, wy - 8), (42, wy - 8), (42, wy + 8), (40, wy + 8)], close=True,
                       dxfattribs={"layer": "OUTLINE"})
    txt(msp, 40, wy - 14, "垫圈 8 GB/T 97.1", 3.5, "DIM")
    table_bordered(msp, 120, 180, [["代号", "名称", "规格", "数量", "材料"],
        ["GB5783", "六角螺栓", "M8×30", "4", "8.8级"],
        ["GB6170", "六角螺母", "M8", "4", "8级"],
        ["GB97.1", "平垫圈", "8", "8", "钢"]], 26, 7)
    save(doc, "pick_part.dxf")


def view_pick():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "标准件 三视图（领料台对象）", scale="2:1", doc_no="GB-P4V")
    three_views_box(msp, 40, 120, 30, 8, 8, True)
    msp.add_lwpolyline([(40 + 6.5 * math.cos(math.radians(60 * k + 30)), 80 + 6.5 * math.sin(math.radians(60 * k + 30)))
                        for k in range(6)], close=True, dxfattribs={"layer": "OUTLINE"})
    txt(msp, 40, 96, "俯视（六角）", 3.5, "DIM")
    save(doc, "pick_3view.dxf")


# ---------- 装配台 ----------
def sheet_asm():
    doc = new_std_doc()
    msp = doc.modelspace()
    t = T
    h = t["housing"]
    frame(msp, "装配台 · 齿轮箱装配图", scale="1:2", doc_no="GB-P5", material="外购+自制", mass="12.6")
    cx, cy = 90, 110
    msp.add_lwpolyline([(cx - h["L"] * 0.3, cy - h["H"] * 0.3), (cx + h["L"] * 0.3, cy - h["H"] * 0.3),
                        (cx + h["L"] * 0.3, cy + h["H"] * 0.3), (cx - h["L"] * 0.3, cy + h["H"] * 0.3)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    yc = A * 0.3
    gear_face(msp, cx, cy + yc, t["pinion"], P["bore"], P["keyway"], False, 0.3)
    gear_face(msp, cx, cy - yc, t["wheel"], P["bore"], P["keyway"], False, 0.3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            circle3(msp, cx + sx * h["L"] * 0.26, cy + sy * yc, t["bearings"]["outerD"] * 0.3, "OUTLINE")
    for sx in (-1, 1):
        for sy in (-1, 1):
            msp.add_circle((cx + sx * (h["L"] * 0.3 - 6), cy + sy * (h["H"] * 0.3 - 6)), 3,
                           dxfattribs={"layer": "OUTLINE"})
    items = [(t["bom"][0], cx, cy - yc), (t["bom"][1], cx, cy + yc),
             (t["bom"][2], cx + 20, cy + yc), (t["bom"][3], cx - 20, cy - yc),
             (t["bom"][4], cx, cy - h["H"] * 0.3), (t["bom"][5], cx, cy + h["H"] * 0.3),
             (t["bom"][6], cx + h["L"] * 0.3 + 6, cy + yc), (t["bom"][7], cx + h["L"] * 0.26, cy + yc),
             (t["bom"][8], cx + h["L"] * 0.3 - 6, cy + h["H"] * 0.3 - 6)]
    items.sort(key=lambda it: -it[2])
    for i, (row, px, py) in enumerate(items):
        balloon(msp, px, py, 165, 175 - i * 12, row["itemNo"])
    table_bordered(msp, 185, 195, [["序", "名称", "数量", "材料"],
        *[ [r["itemNo"], r["name"], r["qty"], r["material"]] for r in t["bom"] ]], 22, 6)
    txt(msp, 30, 64, "装配要求：齿轮中心与轴中心偏差≤0.000；轴承预紧按扭矩表；紧固件按 GB 号领料", 3.5)
    save(doc, "asm_part.dxf")


# ---------- 成品库 ----------
def sheet_store():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "成品库 · 货架布局与成品", scale="1:5", doc_no="GB-P6", material="HT200/45钢")
    for i in range(3):
        y = 50 + i * 32
        msp.add_lwpolyline([(30, y), (130, y), (130, y + 20), (30, y + 20)], close=True,
                           dxfattribs={"layer": "OUTLINE"})
        for px in (30, 130):
            msp.add_line((px, y), (px, y + 20), dxfattribs={"layer": "OUTLINE"})
        txt(msp, 34, y + 8, "层%d" % (i + 1), 3.5, "DIM")
    circle3(msp, 200, 110, 30, "OUTLINE")
    circle3(msp, 200, 110, 16, "OUTLINE")
    txt(msp, 182, 148, "成品齿轮箱", 4, "DIM")
    table_bordered(msp, 160, 185, [["成品", "数量", "总重kg"],
        ["齿轮箱 GB-2026-001", "1", round(sum(r["totalMass"] for r in T["bom"]), 2)]], 30, 7)
    save(doc, "store_sheet.dxf")


def view_store():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "成品货架 三视图", scale="1:5", doc_no="GB-P6V")
    three_views_box(msp, 40, 120, 60, 40, 24, True)
    save(doc, "store_3view.dxf")


# ---------- 充电桩 ----------
def sheet_charge():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "充电桩 · 布置图", scale="1:2", doc_no="GB-P7", material="钣金")
    msp.add_lwpolyline([(40, 60), (70, 60), (70, 110), (40, 110)], close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(46, 88), (64, 88), (64, 104), (46, 104)], close=True, dxfattribs={"layer": "OUTLINE"})
    txt(msp, 44, 114, "充电桩", 4, "DIM")
    msp.add_line((70, 85), (120, 85), dxfattribs={"layer": "OUTLINE"})
    txt(msp, 88, 89, "电缆", 3.5, "DIM")
    circle3(msp, 145, 85, 20, "OUTLINE")
    txt(msp, 128, 62, "AGV 充电位", 3.5, "DIM")
    table_bordered(msp, 180, 120, [["项", "值"], ["额定", "220V/16A"], ["充满", "45min"], ["触发", "电量<20%"]], 30, 7)
    save(doc, "charge_sheet.dxf")


def view_charge():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "充电桩 三视图", scale="1:2", doc_no="GB-P7V")
    three_views_box(msp, 60, 110, 12, 8, 8, True)
    save(doc, "charge_3view.dxf")


# ---------- MES / Broker / 仪表板 ----------
def sheet_mes():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "MES 订单源 · 订单参数表", scale="-", doc_no="GB-P8")
    table_bordered(msp, 30, 180, [
        ["参数", "值", "参数", "值"],
        ["模数 m", P["module"], "齿数 z1/z2", "%d/%d" % (P["z1"], P["z2"])],
        ["齿宽", P["faceWidth"], "孔径", P["bore"]],
        ["键槽", "%sx%s" % (P["keyway"]["width"], P["keyway"]["depth"]), "功率 kW", P["inputPowerKw"]],
        ["转速 r/min", P["inputRpm"], "数量", P["quantity"]],
    ], 40, 8)
    fx = 30
    for label in ["订单", "参数化", "排产", "执行", "遥测", "仪表板"]:
        msp.add_lwpolyline([(fx, 95), (fx + 32, 95), (fx + 32, 111), (fx, 111)], close=True,
                           dxfattribs={"layer": "OUTLINE"})
        txt(msp, fx + 7, 101, label, 3.5, "DIM")
        if fx < 210:
            msp.add_line((fx + 32, 103), (fx + 40, 103), dxfattribs={"layer": "DIM"})
            arrow_chevron(msp, fx + 40, 103, 0)
        fx += 42
    txt(msp, 60, 128, "数据流：订单JSON → 参数化生成 → A*排产 → MQTT遥测 → 仪表板呈现", 3.5)
    save(doc, "mes_sheet.dxf")


def sheet_mqtt():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "MQTT Broker · 星形拓扑与主题", scale="-", doc_no="GB-P9")
    cx, cy = 140, 140
    msp.add_circle((cx, cy), 14, dxfattribs={"layer": "OUTLINE"})
    cl(msp, cx - 10, cy, cx + 10, cy)
    cl(msp, cx, cy - 10, cx, cy + 10)
    txt(msp, cx - 9, cy - 2, "Broker", 4, "DIM")
    nodes = [("MES 订单源", 90, "factory/gearbox/order"), ("仪表板", 0, "factory/#"),
             ("装配台", 270, "factory/workshop/cmd"), ("CNC_01", 160, "factory/workshop/telemetry"),
             ("CNC_02", 220, "factory/gearbox/temp"), ("CNC_03", 320, "factory/workshop/telemetry")]
    for name, ang, topic in nodes:
        a = math.radians(ang)
        x, y = cx + 85 * math.cos(a), cy + 55 * math.sin(a)
        msp.add_circle((x, y), 14, dxfattribs={"layer": "OUTLINE"})
        txt(msp, x - 12, y - 1.5, name, 3, "DIM")
        msp.add_line((cx + 15 * math.cos(a), cy + 15 * math.sin(a)),
                     (x - 14 * math.cos(a), y - 14 * math.sin(a)), dxfattribs={"layer": "DIM"})
        txt(msp, x - 24, y - 20, topic, 3, "DIM")
    save(doc, "mqtt_sheet.dxf")


def sheet_dash():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "仪表板 · KPI 面板布局", scale="-", doc_no="GB-P10")
    for name, x, y, w, h in [("KPI 卡片区", 30, 110, 110, 55), ("甘特区", 150, 110, 110, 55),
                             ("告警日志区", 30, 40, 110, 60), ("趋势区", 150, 40, 110, 60)]:
        msp.add_lwpolyline([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], close=True,
                           dxfattribs={"layer": "OUTLINE"})
        txt(msp, x + 5, y + h - 8, name, 4, "DIM")
    save(doc, "dash_sheet.dxf")


def sheet_raw():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "原料库 · 原料架布局", scale="1:5", doc_no="GB-P11", material="45钢棒料")
    for i in range(3):
        y = 50 + i * 32
        msp.add_lwpolyline([(30, y), (130, y), (130, y + 20), (30, y + 20)], close=True,
                           dxfattribs={"layer": "OUTLINE"})
        for k in range(4):
            msp.add_lwpolyline([(36 + k * 24, y + 4), (36 + k * 24 + 18, y + 4),
                                (36 + k * 24 + 18, y + 12), (36 + k * 24, y + 12)],
                               close=True, dxfattribs={"layer": "OUTLINE"})
        txt(msp, 34, y + 22, "层%d 棒料" % (i + 1), 3.5, "DIM")
    circle3(msp, 200, 110, 18, "OUTLINE")
    txt(msp, 178, 134, "AGV 取料位", 3.5, "DIM")
    table_bordered(msp, 160, 185, [["项", "规格"], ["棒料", "⌀45×300"], ["容量", "12 根"], ["取料", "AGV 货叉"]], 30, 7)
    save(doc, "raw_sheet.dxf")


def view_raw():
    doc = new_std_doc()
    msp = doc.modelspace()
    frame(msp, "原料架 三视图", scale="1:5", doc_no="GB-P11V")
    three_views_box(msp, 40, 120, 60, 40, 24, True)
    save(doc, "raw_3view.dxf")


BUILDERS = [sheet_hob_gear, view_hob_gear, sheet_cnc, view_cnc, sheet_qc,
            sheet_pick, view_pick, sheet_asm, sheet_store, view_store,
            sheet_charge, view_charge, sheet_mes, sheet_mqtt, sheet_dash,
            sheet_raw, view_raw]


def main():
    CAD.mkdir(parents=True, exist_ok=True)
    (CAD / "render").mkdir(parents=True, exist_ok=True)
    for fn in BUILDERS:
        fn()


if __name__ == "__main__":
    main()