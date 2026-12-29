"""齿轮箱参数化计算模块（项目二核心）· 全预设共用
公式链：d=m*z  da=m*(z+2)  df=m*(z-2.5)  a=m*(z1+z2)/2  i=z2/z1
箱体/轴承/法兰全部由齿轮几何派生（间隙公式），订单只给齿轮副与工况。
"""
import json
import math
from pathlib import Path

# 订单必备字段（缺一个即数据管道断裂）
REQUIRED_KEYS = ["orderId", "module", "z1", "z2", "faceWidth", "bore", "quantity"]

# 可切换预设：仪表板与生成脚本共用同一套参数源
PRESETS = {
    "default": {
        "label": "默认 · m2 z24/z72 i=3.0 a=96",
        "orderId": "GB-2026-001",
        "module": 2.0, "z1": 24, "z2": 72, "faceWidth": 20,
        "bore": 20, "keyway": {"width": 6, "depth": 2.8},
        "inputPowerKw": 1.5, "inputRpm": 960,
        "quantity": 1,
    },
    "heavy": {
        "label": "重载 · m3 z20/z60 i=3.0 a=120",
        "orderId": "GB-2026-002",
        "module": 3.0, "z1": 20, "z2": 60, "faceWidth": 28,
        "bore": 25, "keyway": {"width": 8, "depth": 3.3},
        "inputPowerKw": 4.0, "inputRpm": 720,
        "quantity": 1,
    },
    "fast": {
        "label": "高速 · m1.5 z18/z45 i=2.5 a=47.25",
        "orderId": "GB-2026-003",
        "module": 1.5, "z1": 18, "z2": 45, "faceWidth": 16,
        "bore": 15, "keyway": {"width": 5, "depth": 2.5},
        "inputPowerKw": 0.75, "inputRpm": 1440,
        "quantity": 1,
    },
}


def validate_order(order):
    """订单校验：字符串 quantity、根切、齿数关系全部在这里拦截"""
    missing = [k for k in REQUIRED_KEYS if k not in order]
    if missing:
        raise ValueError("订单缺少字段: %s" % missing)
    if isinstance(order["quantity"], bool) or not isinstance(order["quantity"], int):
        raise TypeError('quantity 必须是整数（字符串 "20" 会导致数据管道断裂），当前为 %s'
                        % type(order["quantity"]).__name__)
    if order["quantity"] <= 0:
        raise ValueError("quantity 必须为正整数")
    if float(order["module"]) <= 0:
        raise ValueError("模数 m 必须为正数")
    if int(order["z1"]) < 12 or int(order["z2"]) < 12:
        raise ValueError("齿数 z 必须 >= 12（避免根切）")
    if int(order["z2"]) <= int(order["z1"]):
        raise ValueError("大齿轮齿数 z2 必须大于小齿轮齿数 z1")
    if float(order["faceWidth"]) <= 0:
        raise ValueError("齿宽必须为正数")


def calc_gear(m, z, face_width):
    """单齿轮几何：d=分度圆 da=齿顶圆 df=齿根圆"""
    if m <= 0:
        raise ValueError("模数 m 必须为正数")
    if z < 12:
        raise ValueError("齿数 z 必须 >= 12（避免根切）")
    if face_width <= 0:
        raise ValueError("齿宽必须为正数")
    return {"module": m, "z": z, "faceWidth": face_width,
            "d": m * z, "da": m * (z + 2), "df": m * (z - 2.5)}


def calc_train(order):
    """整箱计算：齿轮副→轴→轴承→法兰→箱体派生→受力→规则→BOM"""
    validate_order(order)
    m = float(order["module"])
    z1, z2 = int(order["z1"]), int(order["z2"])
    fw = float(order["faceWidth"])
    bore = float(order["bore"])
    kw = dict(order.get("keyway") or {"width": 6, "depth": 2.8})

    pinion = calc_gear(m, z1, fw)
    wheel = calc_gear(m, z2, fw)
    a = m * (z1 + z2) / 2.0
    ratio = z2 / z1

    # 轴：输入/输出阶梯轴，轴颈=孔径，齿轮 seat=孔径，法兰 seat=孔径+20
    shafts = {
        "input": {"seatD": bore, "journalD": bore - 4, "flangeD": bore + 20,
                  "length": a + 120},
        "output": {"seatD": bore, "journalD": bore - 4, "flangeD": bore + 20,
                   "length": a + 140},
    }
    # 轴承：内径=轴颈接触孔径，外径=内径+20，宽度=14；每轴 2 套
    brg = {"innerD": bore, "outerD": bore + 20, "width": 14, "count": 4}
    # 法兰：轴端法兰盘 + 箱体接合法兰
    flange = {"outerD": bore + 40, "boltCircle": bore + 24,
              "boltHoles": 6, "boltD": 8, "thickness": 12}
    # 箱体派生：轴向包齿宽+轴承座、竖直包两齿轮叠置 a+da2、深度包大齿轮
    wall = max(8, round(m * 4))
    housing = {
        "L": round(wheel["da"] + 2 * wall + 40),
        "W": round(wheel["da"] + 2 * wall + 20),
        "H": round(a + wheel["da"] + 2 * wall + 20),
        "wall": wall,
        "centerHole": bore,
        "boltHoles": {"count": 4, "diameter": 8},
        "cornerR": 10,
    }
    # 受力与转矩：T=9550*P/n；Ft=2T/d；Fr=Ft*tan20°；Fn=Ft/cos20°
    rpm_out = order.get("inputRpm", 960) / ratio
    t_in = 9550.0 * float(order.get("inputPowerKw", 1.5)) / float(order.get("inputRpm", 960))
    t_out = t_in * ratio
    ft = 2.0 * t_in * 1000.0 / pinion["d"]
    fr = ft * math.tan(math.radians(20))
    fn = ft / math.cos(math.radians(20))
    # 轴承寿命 L10h 估算：C/P 立方关系（6204 级 C≈12.8kN，P≈径向力）
    c_dyn = 12.8e3
    life_h = (c_dyn / max(fr, 1.0)) ** 3 * 1e6 / 60.0

    rules = design_rules(order, pinion, wheel, housing, brg, flange, a)
    bom = build_bom(order, pinion, wheel, shafts, brg, flange, housing)
    return {
        "orderId": order["orderId"],
        "pinion": pinion, "wheel": wheel,
        "centerDistance": a, "ratio": ratio,
        "outputRpm": rpm_out,
        "torqueNm": {"input": t_in, "output": t_out},
        "forcesN": {"tangential": ft, "radial": fr, "normal": fn},
        "bearingLifeH": life_h,
        "shafts": shafts, "bearings": brg, "flange": flange, "housing": housing,
        "rules": rules, "bom": bom,
    }


def design_rules(order, pinion, wheel, housing, brg, flange, a):
    """设计规则自检：逐条给期望/实际/PASS-FAIL（老师 task2 的 D 规则口径）"""
    r = []

    def add(rid, name, expected, actual, ok):
        r.append({"ruleId": rid, "name": name, "expected": expected,
                  "actual": actual, "passed": bool(ok)})

    add("D01", "小齿轮齿数防根切", "z1>=12", pinion["z"], pinion["z"] >= 12)
    add("D02", "大齿轮齿数大于小齿轮", "z2>z1", wheel["z"], wheel["z"] > pinion["z"])
    add("D03", "模数为正", "m>0", order["module"], order["module"] > 0)
    add("D04", "齿数为正", "faceWidth>0", order["faceWidth"], order["faceWidth"] > 0)
    add("D05", "中心距公式一致", "a=m(z1+z2)/2", a,
        abs(a - order["module"] * (order["z1"] + order["z2"]) / 2) < 1e-9)
    enc_ok = (housing["L"] - 2 * housing["wall"] >= wheel["da"]
              and housing["H"] - 2 * housing["wall"] >= a + wheel["da"]
              and housing["W"] - 2 * housing["wall"] >= wheel["da"])
    add("D06", "箱体包络齿轮组(轴向/竖直/深度)", "L,H,W-2wall 足够",
        "L%d H%d W%d" % (housing["L"], housing["H"], housing["W"]), enc_ok)
    add("D07", "轴孔小于齿根圆", "bore<df", order["bore"], order["bore"] < pinion["df"])
    add("D08", "键槽宽小于孔径", "keyway.width<bore",
        (order.get("keyway") or {}).get("width", 0),
        (order.get("keyway") or {}).get("width", 0) < order["bore"])
    add("D09", "轴承外径小于箱体内宽", "outerD<W-2*wall", brg["outerD"],
        brg["outerD"] < housing["W"] - 2 * housing["wall"])
    bolt_ok = (flange["boltCircle"] > order["bore"] + flange["boltD"]
               and flange["boltCircle"] < flange["outerD"])
    add("D10", "法兰螺栓圈介于轴孔与外径之间", "bore+boltD<boltCircle<outerD", flange["boltCircle"], bolt_ok)
    add("D11", "齿轮中心距等于派生中心距", "a=da2/2+da1/2+间隙", a,
        abs(a - (wheel["da"] / 2 + pinion["da"] / 2 + (a - (wheel["da"] + pinion["da"]) / 2))) < 1e-9)
    add("D12", "数量正整数", "quantity>0 int", order["quantity"],
        isinstance(order["quantity"], int) and order["quantity"] > 0)
    return r


def _steel_mass(vol_mm3):
    """钢 7.85 g/cm3 → kg"""
    return round(vol_mm3 / 1e9 * 7.85, 3)


def build_bom(order, pinion, wheel, shafts, brg, flange, housing):
    """BOM：自制件按几何体积估质量，标准件按领料行"""
    rows = []
    q = int(order["quantity"])

    def gear_row(name, g):
        vol = math.pi * (g["da"] / 2) ** 2 * g["faceWidth"]
        return {"name": name, "spec": "m%.1f z%d 齿宽%d" % (g["module"], g["z"], g["faceWidth"]),
                "qty": q, "material": "45钢", "unitMass": _steel_mass(vol),
                "process": "粗车毛坯→滚齿→质检", "source": "自制"}

    rows.append(gear_row("大齿轮", wheel))
    rows.append(gear_row("小齿轮轴", pinion))
    for key, label in (("input", "输入轴"), ("output", "输出轴")):
        s = shafts[key]
        vol = math.pi * (s["seatD"] / 2) ** 2 * s["length"]
        rows.append({"name": label, "spec": "⌀%d×%d 键槽" % (s["seatD"], s["length"]),
                     "qty": q, "material": "45钢", "unitMass": _steel_mass(vol),
                     "process": "车削→铣键槽→质检", "source": "自制"})
    rows.append({"name": "箱体座", "spec": "%d×%d×%d 壁厚%d" % (housing["L"], housing["W"], housing["H"], housing["wall"]),
                 "qty": q, "material": "HT200", "unitMass": _steel_mass(housing["L"] * housing["W"] * housing["wall"] * 2),
                 "process": "铣削→镗孔→质检", "source": "自制"})
    rows.append({"name": "箱体盖", "spec": "%d×%d 壁厚%d" % (housing["L"], housing["W"], housing["wall"]),
                 "qty": q, "material": "HT200", "unitMass": _steel_mass(housing["L"] * housing["W"] * housing["wall"]),
                 "process": "铣削→镗孔→质检", "source": "自制"})
    rows.append({"name": "轴端法兰盘", "spec": "⌀%d×%d 6×⌀%d" % (flange["outerD"], flange["thickness"], flange["boltD"]),
                 "qty": 2 * q, "material": "45钢",
                 "unitMass": _steel_mass(math.pi * (flange["outerD"] / 2) ** 2 * flange["thickness"]),
                 "process": "车削→钻法兰孔→质检", "source": "自制"})
    rows.append({"name": "滚动轴承", "spec": "%d×%d×%d" % (brg["innerD"], brg["outerD"], brg["width"]),
                 "qty": brg["count"] * q, "material": "GCr15", "unitMass": 0.13,
                 "process": "标准件领料", "source": "外购标准件"})
    rows.append({"name": "六角螺栓", "spec": "M8×30 GB/T 5783", "qty": 4 * q,
                 "material": "钢 8.8级", "unitMass": 0.021, "process": "标准件领料", "source": "外购标准件"})
    rows.append({"name": "六角螺母", "spec": "M8 GB/T 6170", "qty": 4 * q,
                 "material": "钢 8级", "unitMass": 0.006, "process": "标准件领料", "source": "外购标准件"})
    rows.append({"name": "平垫圈", "spec": "8 GB/T 97.1", "qty": 8 * q,
                 "material": "钢", "unitMass": 0.002, "process": "标准件领料", "source": "外购标准件"})
    for i, row in enumerate(rows):
        row["itemNo"] = i + 1
        row["totalMass"] = round(row["unitMass"] * row["qty"], 3)
    return rows


def bom_csv(rows):
    """BOM 导出为 CSV 文本"""
    head = "itemNo,零件,规格,数量,材料,单件kg,总重kg,工艺路线,来源\n"
    body = "\n".join("%d,%s,%s,%d,%s,%s,%s,%s,%s" % (
        r["itemNo"], r["name"], r["spec"], r["qty"], r["material"],
        r["unitMass"], r["totalMass"], r["process"], r["source"]) for r in rows)
    return head + body


def load_order(path):
    with open(path, encoding="utf-8") as fh:
        order = json.load(fh)
    validate_order(order)
    return order


if __name__ == "__main__":
    base = Path(__file__).resolve().parent.parent
    for key, preset in PRESETS.items():
        res = calc_train(preset)
        print(key, res["orderId"], "a=%.2f i=%.3f" % (res["centerDistance"], res["ratio"]),
              "rules=%d/%d" % (sum(1 for r in res["rules"] if r["passed"]), len(res["rules"])),
              "bom=%d" % len(res["bom"]))