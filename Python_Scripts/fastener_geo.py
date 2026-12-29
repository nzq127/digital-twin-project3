"""紧固件几何模块（项目一核心）
侧视 + 端面视图几何全参数化；五朝向 = 上/下/左/右（侧视旋转）+ 朝图纸（端面视图）。
块引用与 INSERT 旋转共用本几何，规格表由 generate_fasteners.py 落盘。
"""
import math

# 国标规格：M8×30 螺栓 / M8 螺母 / 8 垫圈（GB/T 5783 / 6170 / 97.1）
SPECS = {
    "BOLT_M8x30": {"gb": "GB/T 5783", "d": 8, "length": 30, "headAf": 13, "headH": 5.3},
    "NUT_M8": {"gb": "GB/T 6170", "d": 8, "headAf": 13, "headH": 6.5},
    "WASHER_8": {"gb": "GB/T 97.1", "d": 8, "od": 16, "id": 8.4, "th": 1.6},
}

# 五朝向：四侧视角度 + 朝图纸（端面视图，不走旋转）
SIDE_ORIENTS = {"right": 0.0, "up": 90.0, "left": 180.0, "down": 270.0}


def _rot(px, py, ang):
    """绕原点旋转角度（度），用于侧视朝向变换"""
    a = math.radians(ang)
    c, s = math.cos(a), math.sin(a)
    return (px * c - py * s, px * s + py * c)


def side_segments(kind):
    """侧视线段表：局部坐标，轴线沿 +x，头部在 x<=0"""
    spec = SPECS[kind]
    segs = []
    if kind.startswith("BOLT"):
        af, hh, d, L = spec["headAf"], spec["headH"], spec["d"], spec["length"]
        segs += [(-hh, -af / 2), (-hh, af / 2), (0, af / 2), (0, -af / 2), (-hh, -af / 2)]  # 头部
        segs += [(0, -d / 2), (L, -d / 2), (L, d / 2), (0, d / 2), (0, -d / 2)]  # 杆部
        for k in range(1, 6):  # 螺纹末段示意线
            x = L - k * 3
            segs += [(x, -d / 2), (x, d / 2)]
    elif kind.startswith("NUT"):
        af, hh, d = spec["headAf"], spec["headH"], spec["d"]
        segs += [(0, -af / 2), (hh, -af / 2), (hh, af / 2), (0, af / 2), (0, -af / 2)]
        segs += [(0, -d / 2), (hh, -d / 2), (hh, d / 2), (0, d / 2)]  # 内孔示意
    elif kind.startswith("WASHER"):
        od, th = spec["od"], spec["th"]
        segs += [(0, -od / 2), (th, -od / 2), (th, od / 2), (0, od / 2), (0, -od / 2)]
        segs += [(0, -spec["id"] / 2), (th, -spec["id"] / 2), (th, spec["id"] / 2), (0, spec["id"] / 2)]
    return segs


def end_geometry(kind):
    """端面视图：外圆/内孔 + 六角轮廓（对角径 = 对边径/cos30°）"""
    spec = SPECS[kind]
    holes = [spec["d"] / 2] if kind.startswith(("BOLT", "NUT")) else [spec["id"] / 2]
    if kind.startswith("WASHER"):
        return {"hex": [], "holes": holes, "outer": spec["od"]}
    af = spec["headAf"]
    corners = af / math.cos(math.radians(30))
    hexpts = [(corners / 2 * math.cos(math.radians(60 * k + 30)),
               corners / 2 * math.sin(math.radians(60 * k + 30))) for k in range(6)]
    return {"hex": hexpts, "holes": holes, "outer": corners}


def draw_side(msp, kind, x, y, ang, layer):
    """在 (x,y) 画侧视，ang 为朝向角（度）"""
    # 折线分组绘制：头部/杆部/螺纹线/内孔各自独立
    groups = _segment_groups(kind)
    for g in groups:
        pts = [_rot(px + x, py, ang) for px, py in g]
        msp.add_lwpolyline(pts, dxfattribs={"layer": layer})


def _segment_groups(kind):
    """把侧视几何拆成独立折线组（头部/杆部/螺纹线/内孔）"""
    spec = SPECS[kind]
    groups = []
    if kind.startswith("BOLT"):
        af, hh, d, L = spec["headAf"], spec["headH"], spec["d"], spec["length"]
        groups.append([(-hh, -af / 2), (-hh, af / 2), (0, af / 2), (0, -af / 2), (-hh, -af / 2)])
        groups.append([(0, -d / 2), (L, -d / 2), (L, d / 2), (0, d / 2)])
        for k in range(1, 6):
            x = L - k * 3
            groups.append([(x, -d / 2), (x, d / 2)])
    elif kind.startswith("NUT"):
        af, hh, d = spec["headAf"], spec["headH"], spec["d"]
        groups.append([(0, -af / 2), (hh, -af / 2), (hh, af / 2), (0, af / 2), (0, -af / 2)])
        groups.append([(0, -d / 2), (hh, -d / 2), (hh, d / 2), (0, d / 2)])
    elif kind.startswith("WASHER"):
        od, th, idia = spec["od"], spec["th"], spec["id"]
        groups.append([(0, -od / 2), (th, -od / 2), (th, od / 2), (0, od / 2), (0, -od / 2)])
        groups.append([(0, -idia / 2), (th, -idia / 2), (th, idia / 2), (0, idia / 2)])
    return groups


def build_blocks(doc, layer="FASTENER"):
    """在给定文档内建紧固件块库：每种 侧视块(_SIDE) + 端面块(_END)
    项目一库文件与项目二装配图共用，装配图用 INSERT 引用实现块引用装配。"""
    names = {}
    for kind in SPECS:
        side_name = kind + "_SIDE"
        end_name = kind + "_END"
        side = doc.blocks.new(side_name)
        for g in _segment_groups(kind):
            side.add_lwpolyline(g, dxfattribs={"layer": layer})
        end = doc.blocks.new(end_name)
        geo = end_geometry(kind)
        end.add_circle((0, 0), geo["outer"] / 2, dxfattribs={"layer": layer})
        for h in geo["holes"]:
            end.add_circle((0, 0), h, dxfattribs={"layer": layer})
        end.add_lwpolyline(geo["hex"], close=True, dxfattribs={"layer": layer})
        names[kind] = {"side": side_name, "end": end_name}
    return names


def draw_end(msp, kind, x, y, layer):
    """在 (x,y) 画端面视图（朝图纸朝向）：外圆 + 六角 + 内孔"""
    geo = end_geometry(kind)
    msp.add_circle((x, y), geo["outer"] / 2, dxfattribs={"layer": layer})
    for h in geo["holes"]:
        msp.add_circle((x, y), h, dxfattribs={"layer": layer})
    msp.add_lwpolyline([(px + x, py + y) for px, py in geo["hex"]],
                       close=True, dxfattribs={"layer": layer})