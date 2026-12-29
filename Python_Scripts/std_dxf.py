"""标准工程图绘图库（GB/T 14689 图框+标题栏 / GB/T 4457.4 线型线宽 /
GB/T 4458.4 尺寸标注 / 球标+明细栏 / 三视图 / 中文字体样式）"""
import math

import ezdxf

A4 = (297, 210)
LINEWEIGHT = {"OUTLINE": 50, "CENTERLINE": 25, "DIM": 25, "HATCH": 13,
              "TEXT": 25, "TITLE": 35, "FASTENER": 30}


def new_std_doc(extra_layers=None):
    doc = ezdxf.new("R2010", setup=True)
    doc.header["$INSUNITS"] = 4
    doc.header["$MEASUREMENT"] = 1
    base = {"OUTLINE": (7, "CONTINUOUS"), "CENTERLINE": (1, "CENTER"),
            "DIM": (3, "CONTINUOUS"), "HATCH": (8, "CONTINUOUS"),
            "TEXT": (7, "CONTINUOUS"), "TITLE": (4, "CONTINUOUS")}
    if extra_layers:
        base.update(extra_layers)
    for name, (color, lt) in base.items():
        doc.layers.add(name, color=color, linetype=lt, lineweight=LINEWEIGHT.get(name, 25))
    st = doc.styles.new("HZ")
    st.dxf.font = "simhei.ttf"
    return doc


def txt(msp, x, y, s, h=3.5, layer="TEXT"):
    msp.add_text(s, dxfattribs={"layer": layer, "height": h, "style": "HZ"}).set_placement((x, y))


def frame(msp, title, scale="1:1", qty=1, material="-", mass="-", doc_no="-"):
    W, H = A4
    msp.add_lwpolyline([(0, 0), (W, 0), (W, H), (0, H)], close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(25, 5), (W - 5, 5), (W - 5, H - 5), (25, H - 5)], close=True,
                       dxfattribs={"layer": "OUTLINE"})
    x0, y0 = W - 5 - 180, 5
    msp.add_lwpolyline([(x0, y0), (x0 + 180, y0), (x0 + 180, y0 + 56), (x0, y0 + 56)],
                       close=True, dxfattribs={"layer": "TITLE"})
    for i in range(1, 4):
        msp.add_line((x0, y0 + i * 14), (x0 + 180, y0 + i * 14), dxfattribs={"layer": "TITLE"})
    msp.add_line((x0 + 90, y0), (x0 + 90, y0 + 56), dxfattribs={"layer": "TITLE"})
    th = 6 if len(title) <= 10 else 4.5
    txt(msp, x0 + 4, y0 + 44, title, th, "TITLE")
    txt(msp, x0 + 6, y0 + 30, "图号 %s" % doc_no, 4, "TITLE")
    txt(msp, x0 + 6, y0 + 16, "比例 %s" % scale, 4, "TITLE")
    txt(msp, x0 + 96, y0 + 44, "数量 %s" % qty, 4, "TITLE")
    txt(msp, x0 + 96, y0 + 30, "材料 %s" % material, 4, "TITLE")
    txt(msp, x0 + 96, y0 + 16, "总重 %s kg" % mass, 4, "TITLE")
    txt(msp, x0 + 96, y0 + 2, "单位 mm · W14 项目三", 3.5, "TITLE")


def cl(msp, x1, y1, x2, y2):
    msp.add_line((x1, y1), (x2, y2), dxfattribs={"layer": "CENTERLINE"})


def _arrow(msp, x, y, ang):
    L, Wd = 3.5, 1.2
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [(x, y),
           (x - L * ca + Wd * sa, y - L * sa - Wd * ca),
           (x - L * ca - Wd * sa, y - L * sa + Wd * ca)]
    msp.add_lwpolyline(pts, close=True, dxfattribs={"layer": "DIM"})


def dim_h(msp, x1, x2, y, text, ext_from=None):
    """水平尺寸：尺寸线+两端实心箭头+尺寸界线+文字"""
    if ext_from is not None:
        msp.add_line((x1, ext_from), (x1, y), dxfattribs={"layer": "DIM"})
        msp.add_line((x2, ext_from), (x2, y), dxfattribs={"layer": "DIM"})
    msp.add_line((x1, y), (x2, y), dxfattribs={"layer": "DIM"})
    _arrow(msp, x1, y, 0)
    _arrow(msp, x2, y, math.pi)
    txt(msp, (x1 + x2) / 2 - len(text) * 1.2, y + 1.5, text, 3.5, "DIM")


def dim_v(msp, y1, y2, x, text, ext_from=None):
    if ext_from is not None:
        msp.add_line((ext_from, y1), (x, y1), dxfattribs={"layer": "DIM"})
        msp.add_line((ext_from, y2), (x, y2), dxfattribs={"layer": "DIM"})
    msp.add_line((x, y1), (x, y2), dxfattribs={"layer": "DIM"})
    _arrow(msp, x, y1, math.pi / 2)
    _arrow(msp, x, y2, -math.pi / 2)
    txt(msp, x + 1.5, (y1 + y2) / 2 - 2, text, 3.5, "DIM")


def circle3(msp, cx, cy, r, layer="OUTLINE"):
    msp.add_circle((cx, cy), r, dxfattribs={"layer": layer})
    cl(msp, cx - r * 1.15, cy, cx + r * 1.15, cy)
    cl(msp, cx, cy - r * 1.15, cx, cy + r * 1.15)


def leader_txt(msp, px, py, tx, ty, text):
    """引线标注：文字放在几何外侧，避免叠线"""
    msp.add_line((px, py), (tx, ty), dxfattribs={"layer": "DIM"})
    txt(msp, tx + 2, ty - 1, text, 3.5, "DIM")


def balloon(msp, px, py, bx, by, num):
    msp.add_line((px, py), (bx, by), dxfattribs={"layer": "DIM"})
    msp.add_circle((bx, by), 4, dxfattribs={"layer": "DIM"})
    txt(msp, bx - 1.6, by - 1.6, str(num), 3.5, "DIM")


def table_bordered(msp, x, y, rows, colw, rowh=6):
    """带框线明细栏/参数表：rows 首行为表头"""
    cols = len(rows[0])
    w = colw * cols
    msp.add_lwpolyline([(x, y), (x + w, y), (x + w, y - rowh * len(rows)), (x, y - rowh * len(rows))],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    for i in range(1, len(rows)):
        msp.add_line((x, y - i * rowh), (x + w, y - i * rowh), dxfattribs={"layer": "OUTLINE"})
    for c in range(1, cols):
        msp.add_line((x + c * colw, y), (x + c * colw, y - rowh * len(rows)), dxfattribs={"layer": "OUTLINE"})
    for ri, row in enumerate(rows):
        for ci, cell in enumerate(row):
            txt(msp, x + ci * colw + 2, y - ri * rowh - rowh + 2, str(cell), 3.2,
                "TITLE" if ri == 0 else "TEXT")


def gear_face(msp, cx, cy, g, bore, keyway, dim=True, k=1):
    """齿轮端面：分度/齿顶/齿根圆+中心线+齿向示意+孔+键槽+尺寸
    k=视图比例系数（几何按 k 缩放，尺寸文字标真实值）"""
    rp, ra, rf = g["d"] / 2 * k, g["da"] / 2 * k, g["df"] / 2 * k
    bore_k, kw, kd = bore * k, keyway["width"] * k, keyway["depth"] * k
    msp.add_circle((cx, cy), rp, dxfattribs={"layer": "CENTERLINE"})
    msp.add_circle((cx, cy), ra, dxfattribs={"layer": "OUTLINE"})
    msp.add_circle((cx, cy), rf, dxfattribs={"layer": "OUTLINE"})
    cl(msp, cx - ra * 1.2, cy, cx + ra * 1.2, cy)
    cl(msp, cx, cy - ra * 1.2, cx, cy + ra * 1.2)
    n = int(g["z"])
    pitch = 2 * math.pi / n
    w1, w2 = pitch * 0.28, pitch * 0.16
    for i in range(n):
        a = pitch * i
        msp.add_lwpolyline([
            (cx + rf * math.cos(a - w1), cy + rf * math.sin(a - w1)),
            (cx + ra * math.cos(a - w2), cy + ra * math.sin(a - w2)),
            (cx + ra * math.cos(a + w2), cy + ra * math.sin(a + w2)),
            (cx + rf * math.cos(a + w1), cy + rf * math.sin(a + w1))],
            close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_circle((cx, cy), bore_k / 2, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(cx - kw / 2, cy + bore_k / 2), (cx + kw / 2, cy + bore_k / 2),
                        (cx + kw / 2, cy + bore_k / 2 + kd), (cx - kw / 2, cy + bore_k / 2 + kd)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    if dim:
        dim_h(msp, cx - ra, cx + ra, cy + ra + 6, "da%.0f" % g["da"], ext_from=cy + ra)
        leader_txt(msp, cx - rf * 0.7, cy - rf * 0.7, cx - ra - 26, cy - ra - 12,
                   "d%.0f df%.0f b%.0f" % (g["d"], g["df"], g["faceWidth"]))


def three_views_box(msp, x, y, w, h, d, label_front=True):
    """长方体三视图：主视(w×h) 俯视(w×d) 侧视(h×d)，第一角排列"""
    msp.add_lwpolyline([(x, y), (x + w, y), (x + w, y + h), (x, y + h)], close=True,
                       dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(x, y - d - 16), (x + w, y - d - 16), (x + w, y - 16), (x, y - 16)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    msp.add_lwpolyline([(x + w + 16, y), (x + w + 16 + d, y), (x + w + 16 + d, y + h), (x + w + 16, y + h)],
                       close=True, dxfattribs={"layer": "OUTLINE"})
    if label_front:
        txt(msp, x, y + h + 3, "主视", 3.5, "DIM")
        txt(msp, x, y - d - 20, "俯视", 3.5, "DIM")
        txt(msp, x + w + 16, y + h + 3, "侧视", 3.5, "DIM")