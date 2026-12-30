"""角色演示 PPT 生成 v3（叙事+版式+交付全模板）
结构：封面→钩子SCQA→电梯演讲→叙事弧→内容(结论句标题,≤4 bullets,18pt)→CTA→Q&A→附录
每页演讲者备注含讲稿要点+秒数（每份总时长≤8min）；另出 5 页路演 lite 版。
版式：浅底黑标题+蓝副标+斜体标语+页脚+角色标签锚点；内容页仅 1 装饰母题。
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import ezdxf
from ezdxf.addons.drawing import RenderContext, Frontend
from ezdxf.addons.drawing.matplotlib import MatplotlibBackend
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "PPT"
IMG = BASE / "Output_Data" / "ppt_imgs"
OUT.mkdir(exist_ok=True)
IMG.mkdir(parents=True, exist_ok=True)

BG = RGBColor(0xF7, 0xF8, 0xFA)
INK = RGBColor(0x11, 0x18, 0x27)
BLUE = RGBColor(0x25, 0x63, 0xEB)
GRAY = RGBColor(0x6B, 0x72, 0x80)
DARK = RGBColor(0x37, 0x41, 0x51)
LIGHT = RGBColor(0xBF, 0xD3, 0xF6)
BLACK = RGBColor(0x11, 0x11, 0x11)

SW, SH = 13.333, 7.5

LAYOUT = json.load(open(BASE / "Output_Data" / "layout.json", encoding="utf-8"))
SCHED = json.load(open(BASE / "Output_Data" / "schedule_result.json", encoding="utf-8"))
CALC = json.load(open(BASE / "Output_Data" / "gearbox_calc_default.json", encoding="utf-8"))
FAST = json.load(open(BASE / "Output_Data" / "fasteners.json", encoding="utf-8"))
VERIFY = json.load(open(BASE / "Output_Data" / "verify_report.json", encoding="utf-8"))
CROSS = json.load(open(BASE / "Output_Data" / "crosslang_report.json", encoding="utf-8"))


def dxf_to_png(dxf, name):
    png = IMG / (name + ".png")
    if png.exists():
        return png
    doc = ezdxf.readfile(dxf)
    fig = plt.figure(figsize=(11, 7.5))
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_axis_off()
    Frontend(RenderContext(doc), MatplotlibBackend(ax)).draw_layout(doc.modelspace())
    fig.savefig(png, dpi=140)
    plt.close(fig)
    return png


def new_slide(prs):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = BG
    return slide


def txt(slide, x, y, w, h, text, size=14, bold=False, color=DARK, italic=False, underline=False, link=None):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    r = p.runs[0] if p.runs else p.add_run()
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.italic = italic
    r.font.underline = underline
    r.font.color.rgb = color
    r.font.name = "Microsoft YaHei"
    if link:
        r.hyperlink.address = link
    return tb


def bullets(slide, x, y, w, h, items, size=18):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, b in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = b
        p.space_after = Pt(10)
        for r in p.runs:
            r.font.size = Pt(size)
            r.font.color.rgb = DARK
            r.font.name = "Microsoft YaHei"
    return tb


def footer(slide, role_label, tag):
    txt(slide, 0.8, 7.05, 8.0, 0.35, "项目三 · 数字孪生车间  |  %s  |  汇报人：________" % role_label, 10, color=GRAY)
    txt(slide, 11.6, 7.05, 1.5, 0.35, tag, 12, italic=True, color=BLUE)


def accent_bar(slide, x, y, w=1.2):
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(0.06))
    bar.fill.solid()
    bar.fill.fore_color.rgb = BLUE
    bar.line.fill.background()


def checker(slide, x, y, n=2, s=0.16, color=BLUE):
    for i in range(n):
        for j in range(n):
            if (i + j) % 2 == 0:
                sq = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x + j * s), Inches(y + i * s), Inches(s), Inches(s))
                sq.fill.solid()
                sq.fill.fore_color.rgb = color
                sq.line.fill.background()


def star4(slide, x, y, s=0.6, color=BLUE):
    st = slide.shapes.add_shape(MSO_SHAPE.STAR_4_POINT, Inches(x), Inches(y), Inches(s), Inches(s))
    st.fill.solid()
    st.fill.fore_color.rgb = color
    st.line.fill.background()


def grid_square(slide, x, y, w=1.0, h=0.8, color=BLUE):
    g = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    g.fill.background()
    g.line.color.rgb = color
    g.line.width = Pt(1.2)
    v = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x + w / 2 - 0.015), Inches(y), Inches(0.03), Inches(h))
    v.fill.solid(); v.fill.fore_color.rgb = color; v.line.fill.background()
    hh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y + h / 2 - 0.015), Inches(w), Inches(0.03))
    hh.fill.solid(); hh.fill.fore_color.rgb = color; hh.line.fill.background()


def cover_motifs(slide):
    grid_square(slide, 8.6, 1.9, 1.0, 0.8)
    checker(slide, 10.9, 1.6, 3, 0.22)
    grid_square(slide, 11.9, 2.1, 0.9, 0.6, BLACK)
    star4(slide, 10.4, 2.6, 0.55, BLUE)
    star4(slide, 9.9, 2.9, 0.45, LIGHT)
    checker(slide, 11.9, 4.0, 3, 0.2)
    star4(slide, 9.3, 4.6, 0.8, BLACK)
    checker(slide, 9.2, 4.4, 3, 0.18, LIGHT)
    star4(slide, 10.7, 5.6, 0.7, INK)
    checker(slide, 11.3, 5.7, 3, 0.2, BLACK)


def notes(slide, sec, script):
    slide.notes_slide.notes_text_frame.text = "[%ds] %s" % (sec, script)


def cover(prs, d, sec=20):
    slide = new_slide(prs)
    txt(slide, 0.8, 1.3, 8.0, 1.0, d["title"], 40, bold=True, color=INK)
    txt(slide, 0.8, 2.4, 8.0, 0.6, d["role"], 24, bold=True, color=BLUE)
    txt(slide, 0.8, 4.2, 6.0, 0.5, d["tagline"], 16, italic=True, color=BLUE)
    txt(slide, 0.8, 5.0, 7.5, 0.5, d["body"], 14, color=DARK)
    txt(slide, 0.8, 5.6, 7.5, 0.4, "汇报人：________        智能制造工程技术 · 大二        W14 Capstone", 13, color=GRAY)
    txt(slide, 0.8, 6.3, 4.0, 0.35, "现场演示（点击直接打开）", 13, bold=True, color=DARK)
    txt(slide, 0.8, 6.65, 8.0, 0.45, d["link"], 16, bold=True, color=BLUE, underline=True, link=d["link"])
    footer(slide, d["role_label"], d["tag"])
    cover_motifs(slide)
    notes(slide, sec, "开场 20 秒：报项目与角色，指向演示链接。")
    return slide


def scqa(prs, d, sec=30):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, d["hook"], 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    quad = [("S 情境", d["scqa"][0]), ("C 冲突", d["scqa"][1]),
            ("Q 疑问", d["scqa"][2]), ("A 答案", d["scqa"][3])]
    pos = [(0.8, 1.6), (6.9, 1.6), (0.8, 4.2), (6.9, 4.2)]
    for (label, body), (x, y) in zip(quad, pos):
        txt(slide, x, y, 5.6, 0.4, label, 16, bold=True, color=BLUE)
        txt(slide, x, y + 0.45, 5.6, 1.9, body, 16, color=DARK)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "钩子+SCQA 30 秒：先抛冲突，再给答案，抓住评审。")
    return slide


def pitch(prs, d, sec=30):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, "电梯演讲", 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    txt(slide, 0.8, 2.0, 11.5, 3.0, d["pitch"], 22, color=INK)
    txt(slide, 0.8, 5.2, 11.5, 0.5, "—— 30 秒版本，路演开场直接用", 14, italic=True, color=GRAY)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "电梯演讲 30 秒：背下来，语速平稳。")
    return slide


def arc(prs, d, sec=25):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, "叙事弧：挑战→选择→突破→验证→交付", 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    x = 0.8
    for i, node in enumerate(d["arc"]):
        box = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(2.2), Inches(2.2), Inches(2.6))
        box.fill.solid()
        box.fill.fore_color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        box.line.color.rgb = BLUE
        box.line.width = Pt(1.2)
        txt(slide, x + 0.15, 2.35, 1.9, 0.4, ["挑战", "选择", "突破", "验证", "交付"][i], 15, bold=True, color=BLUE)
        txt(slide, x + 0.15, 2.85, 1.9, 1.8, node, 13, color=DARK)
        if i < 4:
            txt(slide, x + 2.2, 3.3, 0.4, 0.4, "→", 20, bold=True, color=BLUE)
        x += 2.45
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "叙事弧 25 秒：按五节点一句话串完。")
    return slide


def content(prs, d, s, sec=45):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 11.0, 0.7, s["t"], 24, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    if s.get("b"):
        bullets(slide, 0.8, 1.6, 8.4, 5.0, s["b"])
    if s.get("img"):
        img = dxf_to_png(BASE / "CAD_Models" / s["img"], Path(s["img"]).stem)
        slide.shapes.add_picture(str(img), Inches(8.7), Inches(1.6), width=Inches(4.1))
        if s.get("cap"):
            txt(slide, 8.7, 4.7, 4.1, 0.6, s["cap"], 11, italic=True, color=GRAY)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, s.get("notes", "结论句先讲，再指 bullet。"))
    return slide


def cta(prs, d, sec=20):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, "行动号召：现在就能试", 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    bullets(slide, 0.8, 1.6, 11.5, 2.4, d["cta"])
    txt(slide, 0.8, 4.4, 8.0, 0.45, d["link"], 18, bold=True, color=BLUE, underline=True, link=d["link"])
    txt(slide, 0.8, 5.1, 11.5, 1.2, "验收标准对照：可访问网页 + 全流程演示 + 每人能讲清自己模块。", 16, color=DARK)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "CTA 20 秒：邀请评审点链接，承诺三步试完。")
    return slide


def qa(prs, d, sec=40):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, "Q&A 预案", 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    items = []
    for q, a in d["qa"]:
        items.append("Q：%s" % q)
        items.append("A：%s" % a)
    bullets(slide, 0.8, 1.6, 11.5, 5.2, items, 15)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "Q&A 40 秒：被问到时按答案要点回应，不即兴。")
    return slide


def appendix(prs, d, sec=15):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, "附录：明细数据", 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    bullets(slide, 0.8, 1.6, 11.5, 5.2, d["appendix"], 14)
    txt(slide, 0.8, 6.6, 11.5, 0.4, "取舍说明：课程项目无市场行为，TAM/SOM/融资/财务等模块不适用，故不硬套。", 12, italic=True, color=GRAY)
    footer(slide, d["role_label"], d["tag"])
    checker(slide, 12.5, 0.5)
    notes(slide, sec, "附录 15 秒：备查页，被追问时翻这页。")
    return slide


def build(name, d, lite=False):
    prs = Presentation()
    prs.slide_width = Emu(int(SW * 914400))
    prs.slide_height = Emu(int(SH * 914400))
    cover(prs, d)
    scqa(prs, d)
    pitch(prs, d)
    arc(prs, d)
    if not lite:
        for s in d["slides"] + d.get("extra", []):
            content(prs, d, s)
        cta(prs, d)
        qa(prs, d)
        appendix(prs, d)
    else:
        for s in d["slides"][:3]:
            content(prs, d, s)
        cta(prs, d)
        slide = new_slide(prs)
        txt(slide, 0.8, 0.5, 11.0, 0.7, "路演版索引：详版内容见提交版", 26, bold=True, color=INK)
        accent_bar(slide, 0.8, 1.15)
        bullets(slide, 0.8, 1.6, 11.5, 4.6, [s["t"] for s in d["slides"]] + d["cta"][:1], 15)
        txt(slide, 0.8, 6.3, 8.0, 0.45, d["link"], 16, bold=True, color=BLUE, underline=True, link=d["link"])
        footer(slide, d["role_label"], d["tag"])
        checker(slide, 12.5, 0.5)
        notes(slide, 15, "索引页 15 秒：告诉评审详版在哪。")
    path = OUT / name
    prs.save(path)
    print("%s (%d slides, %.0f KB)" % (name, len(prs.slides._sldIdLst), path.stat().st_size / 1024))


PAGES = "https://nzq127.github.io/digital-twin-project3/"

DECKS = [
    {
        "file": "P0_总览_主控制台", "lite": "P0_lite_总览", "title": "项目三 · 数字孪生车间",
        "role": "总览 · 主控制台", "tagline": "Overview · Pipeline",
        "body": "四层管道 · A* 排产 · MQTT 遥测 · 六阶段闭环 · 铭牌 CAD 弹层",
        "link": PAGES + "index.html", "role_label": "总览 主控制台", "tag": "OVERVIEW",
        "hook": "如何让 CAD 图纸「活」起来？",
        "scqa": ["W14 Capstone 零脚手架，18–20 小时，5 人编程弱基础",
                 "公共 broker 不稳 + 时间紧 + 每人必须讲清自己模块",
                 "怎么交付一个可访问、可讲清、可验证、不断电的全闭环？",
                 "四层管道 + 5 个分支 3D demo + 铭牌 CAD 弹层 + 导览兜底"],
        "pitch": "我们用 20 小时把 CAD 图纸变成会动的工厂：订单驱动齿轮箱生成，A* 排产把 25 小时压到 18 小时，MQTT 让图纸报温度，任何铭牌一点就打开它的标准 CAD 图。",
        "arc": ["零基础+20h 硬约束", "四层管道+分支 demo", "跨语言一致+回退链", "五道防线全绿", "Pages+6 份 PPT 交付"],
        "slides": [
            {"t": "痛点与价值：零基础/20h/broker 不稳 → 全闭环+铭牌+导览兜底",
             "b": ["痛点：编程弱、时间紧、公共 broker 不稳、评审要每人讲清",
                   "价值：订单→齿轮箱→排产→执行→遥测→仪表板全闭环",
                   "兜底：broker 断连本地回放、导览卡分步解说、术语速查"],
             "notes": "痛点 3 条各 10 秒，价值句收尾。"},
            {"t": "评审看三件事：可访问、可讲清、可验证——我们逐条对应",
             "b": ["可访问：GitHub Pages 链接即开即用",
                   "可讲清：导览卡+术语速查+每岗验收自述",
                   "可验证：五道防线+跨语言一致+verify 报告"],
             "notes": "画像=评审者，三条对应三套机制。"},
            {"t": "四层管道：图纸→提取→决策→通信→呈现",
             "b": ["图纸层：CAD_Models（含 17 张标准图）",
                   "提取层：layout.json/workshop.csv/quality_report",
                   "决策层：A* 排产 makespan %.0fh vs 基线 %.0fh" % (SCHED["makespan"], SCHED["baselineMakespan"]),
                   "通信+呈现：MQTT 回退链 + 主控制台/3D demo"],
             "notes": "自底向上指一遍管道。"},
            {"t": "一个控制台管住 5 个 demo 与告警会话",
             "b": ["页签：G1–G5 内嵌前置 + 概览/趋势/告警/A* 验证/分工",
                   "设备卡 CAD 按钮弹工位标准图",
                   "会话仿真：启动/告警/重规划计数",
                   "底部六阶段管道条当导航地图",
                   "五 demo 已完成 3D 验收优化（实体设备/箭头/图例/视图按钮/阶段语义）"],
             "notes": "打开控制台边讲边点。"},
            {"t": "北极星=验收通过且演示零中断；护栏=makespan/闭合率/跨语言",
             "b": ["北极星：验收通过 + 演示零中断",
                   "护栏指标：makespan %.0fh、闭合率 1.0、跨语言全 PASS" % SCHED["makespan"],
                   "过程指标：展开状态 %d、规则 %d/%d、BOM %d 行" % (SCHED["expandedStates"], sum(1 for r in CALC["rules"] if r["passed"]), len(CALC["rules"]), len(CALC["bom"]))],
             "notes": "指标先说北极星再护栏。"},
            {"t": "对照参考站 task1–4：我们的增量是铭牌弹层/导览/跨语言",
             "b": ["参考站：Flask 四站点，参数台与路径为主",
                   "我们增量：铭牌→工位标准 CAD 弹层、导览自动播放、跨语言一致性测试",
                   "差异点即答辩加分点"],
             "notes": "对照表一句带过，增量三点展开。"},
            {"t": "5 人一人一岗，产出互斥不重复",
             "b": ["G1 图纸几何：DXF+标准图库+校验", "G2 数据网格：契约+体素透视",
                   "G3 算法：A*+故障注入", "G4 通信：MQTT+回退链", "G5 集成：控制台+部署+文档"],
             "notes": "分工一句话一岗。"},
        ],
        "extra": [
            {"t": "风险与兜底：broker/时间/卡壳/部署 各有 Plan B",
             "b": ["broker 不稳 → emqx→hivemq→本地回放", "时间超支 → M5 缓冲 + 砍非核心",
                   "卡壳 >30min → 群里问/AI", "部署故障 → Pages/Vercel 互备"],
             "notes": "四条风险各一句。"},
            {"t": "协作接口：契约第一小时冻结，各岗不互等",
             "b": ["layout.json 五字段冻结", "齿轮箱 MES JSON + 紧固件规格表冻结",
                   "interface_contract.md 归档", "产出互斥不重复"],
             "notes": "契约=协作前提。"},
        ],
        "cta": ["① 打开主控制台链接", "② 点任意设备卡或铭牌看标准 CAD 图", "③ 跟导览卡自动播放走完全流程"],
        "qa": [("为什么用 A* 而不是 Dijkstra？", "场内导航用 Dijkstra/BFS，工序优先级是离散决策用 A* 状态搜索，口径与参考站一致"),
               ("broker 断了演示怎么办？", "回退链 emqx→hivemq→本地 simulation_log 回放，零中断"),
               ("怎么证明是你们做的？", "五道防线+跨语言一致测试+每岗验收自述+导览卡"),
               ("和参考站比强在哪？", "铭牌弹层、导览兜底、跨语言一致性、体素 3D 透视")],
        "appendix": ["layout 契约：grid %d×%d、blocked %d、waypoints %d" % (LAYOUT["grid"]["cols"], LAYOUT["grid"]["rows"], len(LAYOUT["blocked"]), len(LAYOUT["waypoints"])),
                     "MQTT 主题：order/telemetry/temp/cmd 四条 + 回退链",
                     "设计规则 %d/%d 通过；verify allOk=%s" % (sum(1 for r in CALC["rules"] if r["passed"]), len(CALC["rules"]), VERIFY["allOk"]),
                     "紧固件：%d 种 × 5 朝向；BOM %d 行" % (len(FAST["kinds"]), len(CALC["bom"]))],
    },
    {
        "file": "P1_G1_图纸与几何", "lite": "P1_lite_G1", "title": "项目三 · 数字孪生车间",
        "role": "G1 · 图纸与几何", "tagline": "Geometry · Precision",
        "body": "CAD 数据源头 · 参数化齿轮 · INSERT 块库 · 几何校验",
        "link": PAGES + "gearbox.html", "role_label": "G1 图纸与几何", "tag": "CAD",
        "hook": "一张图纸怎么变成「会生」的图纸？",
        "scqa": ["课程要求国标工程图 + AutoCAD/ezdxf 建模",
                 "零基础却要出 17 张合规图纸，还要参数化",
                 "怎么让图纸既合规又能随参数再生？",
                 "std_dxf 标准库 + 参数台实时重算 + 参数化 DXF 下载"],
        "pitch": "我是全项目的 CAD 数据源头：17 张标准工程图逐条满足国标，齿轮箱改一个参数整套图纸实时再生，任何铭牌一点就打开它的 DXF。",
        "arc": ["零基础要出国标图", "std_dxf 模板库", "梯形齿+三视图+明细栏", "闭合率 1.0+规则 12/12", "DXF 可下载可打开"],
        "slides": [
            {"t": "我是全项目 CAD 数据源头：图纸→数据→校验一条链",
             "b": ["H57 映射：CAD建模负责人", "产出：workshop/gearbox_asm/3d/fastener_blocks + 标准图 + 校验记录", "下游：G2 提取、G5 呈现都吃我的 DXF"],
             "notes": "先定位再列产出。"},
            {"t": "17 张标准图逐条满足 GB：图框/线型/尺寸/三视图/明细栏",
             "b": ["GB/T 14689 图框+标题栏、GB/T 4457.4 线型线宽",
                   "GB/T 4458.4 尺寸实心箭头+⌀/R+公差 Ra",
                   "第一角三视图 + 球标明细栏 + 中文字体样式"],
             "notes": "逐条指国标号。"},
            {"t": "改一个参数，整套图纸实时再生",
             "b": ["参数台：m/z/齿宽/孔径/键槽/功率/转速可编辑",
                   "爆炸视图滑杆 + 部件显隐", "参数化 DXF 即时生成下载",
             "箱体裂底座+盖、线框开关、爆炸沿轴等距+BOM 顺序标签"],
             "notes": "现场改 m 演示再生。"},
            {"img": "hob_gear_part.dxf", "t": "齿轮副加工图：梯形齿+键槽放大 2:1", "cap": "1:2 · 45钢 · GB-P1",
             "notes": "指梯形齿与放大图。"},
            {"img": "asm_part.dxf", "t": "装配图：9 球标+明细栏+标题栏齐全", "cap": "GB-P5",
             "notes": "数球标对应明细栏。"},
            {"img": "presets/default/gearbox_3d.dxf", "t": "三维实体：3DFACE 建模，AutoCAD 可打开", "cap": "齿轮箱三维",
             "notes": "三维与二维同源参数。"},
            {"t": "闭合率 1.0、中心偏差 0.000、规则 12/12",
             "b": ["闭合轮廓才可栅格化/刀路（CAD 质量=CAM 质量）",
                   "INSERT 插入点=圆心 → 偏差 0.000mm",
                   "verify allOk=%s" % VERIFY["allOk"]],
             "notes": "三个数收尾。"},
        ],
        "extra": [
            {"t": "五朝向块库：一套块库喂全项目",
             "b": ["3 种紧固件 × 5 朝向 = 15 个 INSERT 布置", "块库被齿轮箱装配与主控制台弹层复用",
                   "规格表 fasteners.json 与 DXF 同步"],
             "notes": "块库复用=项目一价值。"},
            {"t": "图纸交付三格式：DXF/SVG/PNG 同源",
             "b": ["DXF：AutoCAD 编辑与下载", "SVG：网页预览与弹层", "PNG：PPT 嵌入与打印"],
             "notes": "三格式同源防漂移。"},
        ],
        "cta": ["① 打开 gearbox.html", "② 改模数 m 看整套图再生", "③ 点部件显隐+爆炸滑杆看装配"],
        "qa": [("梯形齿怎么画的？", "根圆到顶圆每齿四点折线闭合，pitch 均分角度"),
               ("INSERT 块引用是什么？", "标准件做块，装配时按插入点+旋转引用，五朝向"),
               ("DXF 下载后 AutoCAD 打开缺字吗？", "TEXT 样式绑定 simhei 字体，R2010 格式")],
        "appendix": ["标准图 17 张清单：hob/cnc/qc/pick/asm/store/charge/mes/mqtt/dash/raw + 三视图",
                     "校验：closedRatio 1.0、verify allOk=%s、规则 12/12" % VERIFY["allOk"]],
    },
    {
        "file": "P2_G2_数据与网格", "lite": "P2_lite_G2", "title": "项目三 · 数字孪生车间",
        "role": "G2 · 数据与网格", "tagline": "Data · Grid",
        "body": "DXF→CSV→layout 契约 · 体素栅格透视 · 单元格归属",
        "link": PAGES + "g2.html", "role_label": "G2 数据与网格", "tag": "DATA",
        "hook": "图纸里的坐标怎么变成 AGV 能走的路？",
        "scqa": ["车间布局是 DXF 闭合轮廓，路径规划要栅格",
                 "契约不冻结各岗互等；障碍分类易错",
                 "怎么把图纸变成可算、可查、可回放的数据？",
                 "四阶段管道 + layout 契约第一小时冻结 + 体素透视"],
        "pitch": "我管图纸到数据的转化：DXF 提成 CSV、栅格成 65×19 体素、冻结 layout 契约，点任何一格都知道它属于谁。",
        "arc": ["图纸坐标散乱", "四阶段提取管道", "障碍分类+契约冻结", "闭合率 1.0 全绿", "体素 3D 可查归属"],
        "slides": [
            {"t": "图纸先变表格、再变栅格、再变路线——我管这条链",
             "b": ["H57 映射：Python开发负责人（数据）", "产出：layout.json + workshop.csv + fasteners.json", "契约第 1 小时冻结，各岗不互等"],
             "notes": "链条一句话。"},
            {"t": "四阶段管道：DXF→CSV→栅格→waypoints",
             "b": ["① 闭合轮廓 14 条", "② CSV 结构化表格",
                   "③ 栅格 %d×%d、blocked %d" % (LAYOUT["grid"]["cols"], LAYOUT["grid"]["rows"], len(LAYOUT["blocked"])),
                   "④ %d 个 waypoint + journey 顺序" % len(LAYOUT["waypoints"])],
             "notes": "四步各 8 秒。"},
            {"img": "workshop.dxf", "t": "车间 DXF：闭合轮廓是栅格化前提", "cap": "分区/障碍/waypoints",
             "notes": "指闭合矩形。"},
            {"t": "点任何一格体素，都知道它属于谁",
             "b": ["红=blocked 障碍、彩框=分区、青线=journey", "点击查坐标/分区/障碍/最近 waypoint", "AGV 沿决策路径回放", "实体设备+顶视默认+图例+ribbon 路线箭头+hover 查归属"],
             "notes": "现场点一格演示。"},
            {"img": "raw_sheet.dxf", "t": "原料库架布局：棒料+AGV 取料位", "cap": "GB-P11",
             "notes": "原料库存放形态。"},
            {"t": "契约字段冻结：grid/blocked/zones/waypoints/journey",
             "b": ["grid{cols,rows,cell,origin} · blocked[[c,r]]", "zones/waypoints/journey 五字段", "质检 closedRatio=1.0"],
             "notes": "字段念一遍。"},
        ],
        "extra": [
            {"t": "障碍分类：设备/货架/柱 三类 + 可通行分区",
             "b": ["CNC/装配台 = 设备障碍", "货架/成品架 = 仓储障碍", "柱 = 点障碍",
                   "分区 = 可通行区，栅格只拦障碍"],
             "notes": "分类规则讲清。"},
            {"t": "质检报告：闭合率 1.0 是栅格化门槛",
             "b": ["闭合轮廓 14、开放 0", "闭合才可栅格化/刀路", "quality_report.json 供 G3/G5 消费"],
             "notes": "门槛意义。"},
        ],
        "cta": ["① 打开 g2.html", "② 切四阶段步进器", "③ 点体素查归属"],
        "qa": [("栅格 cell 为什么 20mm？", "与障碍最小尺寸匹配，太细状态爆炸"),
               ("障碍怎么分类？", "设备/货架/柱三类 + 分区可通行区"),
               ("契约冻结指什么？", "字段与类型第 1 小时定死，后续只填值")],
        "appendix": ["layout 契约字段表 + blocked %d + waypoints %d" % (len(LAYOUT["blocked"]), len(LAYOUT["waypoints"])),
                     "workshop.csv 15 条轮廓记录"],
    },
    {
        "file": "P3_G3_排查决策与算法", "lite": "P3_lite_G3", "title": "项目三 · 数字孪生车间",
        "role": "G3 · 排查决策与算法", "tagline": "Search · Schedule",
        "body": "A* 状态搜索 · 故障注入重排 · 跨语言一致性",
        "link": PAGES + "g3.html", "role_label": "G3 排查决策与算法", "tag": "ALGO",
        "hook": "机床停一台，排产还最优吗？",
        "scqa": ["11 道工序串行基线 25 小时，超时间预算",
                 "机床并行+前置约束+故障突发",
                 "怎么既最快又抗故障？",
                 "A* 状态搜索 18h + 故障注入重排验证"],
        "pitch": "我让工厂跑得最快还扛得住故障：A* 状态搜索把 25 小时压到 18 小时，注入故障后重排仍是最优。",
        "arc": ["串行 25h 超预算", "A* 状态+可采纳 h", "故障注入仍最优", "跨语言一致全 PASS", "甘特+三栏对比交付"],
        "slides": [
            {"t": "我让工厂跑得最快还扛得住故障",
             "b": ["H57 映射：Python开发负责人（算法）", "产出：schedule_astar.py + schedule_result.json", "口径：决策路径（工序优先级），非地理寻路"],
             "notes": "定位+口径。"},
            {"t": "状态+转移+可采纳 h = 最优排产",
             "b": ["节点=已完成集+机床空闲+工序结束时刻", "转移=下一工序分配", "g=当前 makespan；h=机床负载与装配链下界取大"],
             "notes": "h 可采纳=不高估。"},
            {"t": "25 小时串行压到 18 小时，优化 28%",
             "b": ["makespan %.0fh vs 基线 %.0fh" % (SCHED["makespan"], SCHED["baselineMakespan"]),
                   "展开 %d 状态、前置约束全满足" % SCHED["expandedStates"],
                   "三栏对比：基线/A*/A*+故障"],
             "notes": "三个数。"},
            {"t": "注入故障，看 A* 当场重排",
             "b": ["选机床停机→JS 重跑 A*→新顺序", "站体变红+甘特联动", "makespan 变长但仍故障下最优"],
             "notes": "现场注入演示。"},
            {"img": "cnc_3view.dxf", "t": "加工对象：阶梯轴+箱体三视图", "cap": "GB-P2V",
             "notes": "工序对应零件。"},
            {"t": "Python 与 JS 算同一订单，全 PASS",
             "b": ["diff：d/da/df/a/箱体/BOM/规则数", "修过银行家舍入偏差", "第五道防线"],
             "notes": "一致性=可信。"},
        ],
        "extra": [
            {"t": "甘特与三栏对比：优化效果一眼可见",
             "b": ["逐机床甘特联动回放", "三栏：基线 25h / A* 18h / A*+故障", "展开状态数 = 搜索成本证据", "甘特时间轴/游标/故障窗、视口时钟、对比条、机床类型上色"],
             "notes": "对比图先于结论。"},
            {"t": "h 为什么可采纳：两个下界都不高估",
             "b": ["机床负载下界 = 空闲 + 剩余负载", "装配链下界 = 剩余合装/入库/充电", "取 max 仍 ≤ 真实剩余成本"],
             "notes": "可采纳性=最优性保证。"},
        ],
        "cta": ["① 打开 g3.html", "② 点回放排产", "③ 注入故障看三栏对比"],
        "qa": [("h 为什么可采纳？", "机床负载与装配链都是剩余下界，不高估"),
               ("故障下仍最优怎么证？", "重跑 A* 与暴力对照，顺序一致"),
               ("跨语言测试测什么？", "同订单双实现 diff 关键值")],
        "appendix": ["makespan %.0fh、展开 %d、优化 %.0f%%" % (SCHED["makespan"], SCHED["expandedStates"], SCHED["improvementPct"]),
                     "crosslang allOk=%s" % CROSS["allOk"]],
    },
    {
        "file": "P4_G4_通信与主题", "lite": "P4_lite_G4", "title": "项目三 · 数字孪生车间",
        "role": "G4 · 通信与主题", "tagline": "MQTT · Telemetry",
        "body": "主题体系 · 粒子拓扑监控 · 多 broker 回退链",
        "link": PAGES + "g4.html", "role_label": "G4 通信与主题", "tag": "MQTT",
        "hook": "broker 断了，演示还能跑吗？",
        "scqa": ["设备状态要实时上图，MQTT 是课程必选",
                 "公共 broker 不稳 + 坏数据 + 阈值要可调",
                 "怎么做到通信不断、告警可信、演示不中断？",
                 "主题体系 + 阈值在线编辑 + emqx→hivemq→本地回退链"],
        "pitch": "我管所有消息：四条主题走邮局，阈值改 70°C 当场变红报警，broker 断了切本地回放零中断。",
        "arc": ["状态要实时", "四主题邮局", "阈值+坏数据容错", "回退链零中断", "粒子拓扑可监控"],
        "slides": [
            {"t": "所有消息走邮局，断了切本地回放",
             "b": ["H57 映射：Python开发负责人（通信）", "产出：publisher/subscriber + mqtt_topics.md", "回退链：emqx→hivemq→本地"],
             "notes": "定位+回退。"},
            {"t": "四主题：order/telemetry/temp/cmd",
             "b": ["order：MES 订单下发", "telemetry：阶段/工序遥测", "temp：>82°C 触发报警三动作", "cmd：重排指令下发"],
             "notes": "主题各一句。"},
            {"img": "mqtt_sheet.dxf", "t": "星形拓扑：6 节点+主题标注", "cap": "GB-P9",
             "notes": "Broker 居中。"},
            {"t": "改阈值，看仪表板当场变红",
             "b": ["阈值在线编辑即时生效", "粒子流：青遥测/红温度/紫指令/橙订单", "坏数据非 JSON 忽略不崩溃", "节点语义造型、方向箭头、加载自动演示、断连视觉（灰 Broker+暗线+回退提示）"],
             "notes": "现场改 70。"},
            {"t": "超温变红 = L2 数字影子",
             "b": ["报警+定位+预案三动作", "BEARING 图层变红", "L3：cmd 下发重排联动"],
             "notes": "L2→L3 一句。"},
            {"t": "回退链：演示零中断",
             "b": ["broker 连接失败自动切下一个", "最后本地 simulation_log 回放", "徽章实时显示当前链路"],
             "notes": "断网实验可现场做。"},
        ],
        "extra": [
            {"t": "报警三动作：报警、定位、预案",
             "b": ["报警：日志 + 阈值比对", "定位：BEARING 图层/INSERT 位置", "预案：图层变红 + 重排提示"],
             "notes": "三动作对应课件讨论题。"},
            {"t": "坏数据容错：忽略并记录，不崩溃",
             "b": ["非 JSON 消息忽略", "单位错（°C/F）同桌互检口径", "坏数据留痕可追查"],
             "notes": "容错=鲁棒性。"},
        ],
        "cta": ["① 打开 g4.html", "② 启动发布仿真看粒子", "③ 改阈值+模拟断连"],
        "qa": [("坏数据怎么容错？", "非 JSON 忽略+日志记录，不崩溃"),
               ("回退链顺序？", "emqx→hivemq→本地回放"),
               ("L2 和 L3 区别？", "L2 单向叠加报警，L3 可反向下发指令")],
        "appendix": ["主题表 4 条 + 回退链 3 级", "报警阈值 82°C（课件口径）"],
    },
    {
        "file": "P5_G5_集成与呈现", "lite": "P5_lite_G5", "title": "项目三 · 数字孪生车间",
        "role": "G5 · 集成与呈现", "tagline": "Integration · Pipeline",
        "body": "主控制台 · 六阶段全链路 3D · 部署与文档",
        "link": PAGES + "g5.html", "role_label": "G5 集成与呈现", "tag": "INTEGRATION",
        "hook": "5 个 demo 怎么不散架？",
        "scqa": ["分支 demo 多（5 个 3D 页+控制台）",
                 "评审时间有限，入口必须统一",
                 "怎么一个入口管住所有 demo 并讲清闭环？",
                 "主控制台内嵌页签 + 传送带全链路 + 铭牌弹层全接入"],
        "pitch": "我把所有 demo 收进一个控制台：传送带六阶段逐段点亮，任何铭牌一点就打开它的标准 CAD 图，部署和提交包一次到位。",
        "arc": ["demo 易散", "控制台内嵌+管道条", "铭牌弹层全接入", "五道防线全绿", "Pages+ZIP+报告交付"],
        "slides": [
            {"t": "一个控制台、一条传送带、一个提交包",
             "b": ["H57 映射：组长/架构师+文档展示", "产出：主控制台 + g5.html + 部署链接 + 提交包", "入口统一：页签+管道条+弹层"],
             "notes": "定位。"},
            {"t": "六阶段在传送带上逐段点亮",
             "b": ["订单→参数化→排产→执行→遥测→仪表板", "零件 token 沿带移动", "每阶段产物下载解锁", "流向箭头+阶段号牌、阶段条、视图按钮、齿轮箱上架支架"],
             "notes": "跑一遍全链路。"},
            {"img": "dash_sheet.dxf", "t": "仪表板四区：KPI/甘特/日志/趋势", "cap": "GB-P10",
             "notes": "指四区。"},
            {"t": "铭牌弹层全页接入：一点就开标准图",
             "b": ["设备卡 CAD 按钮 + 画布 waypoint 点击", "2D/3D 页签 + DXF 下载", "无 3D 工位自动隐藏页签"],
             "notes": "现场点两个铭牌。"},
            {"t": "部署与提交一次到位",
             "b": ["Pages：nzq127/digital-twin-project3", "ZIP + 双语报告 + WBS + 6 份 PPT", "脚本独立运行+中文注释"],
             "notes": "提交清单念一遍。"},
            {"t": "五道防线全绿才敢交付",
             "b": ["语法/类型/边界值/抽查", "第五道：跨语言一致性全 PASS", "端到端 simulation_log 闭环"],
             "notes": "防线收尾。"},
        ],
        "extra": [
            {"t": "部署步骤：push → Pages → 验证链接",
             "b": ["git push 到 nzq127/digital-twin-project3", "Pages 选 main 根目录", "验证 7 页全 200"],
             "notes": "部署三步。"},
            {"t": "提交清单对照：全部勾选",
             "b": ["ZIP：脚本+图纸+文档", "双语报告 + WBS + 6 份 PPT", "脚本独立运行 + 中文注释", "目录模板 H57"],
             "notes": "清单念一遍收尾。"},
        ],
        "cta": ["① 打开主控制台", "② 切 G1–G5 页签", "③ 点铭牌看标准图"],
        "qa": [("集成顺序？", "契约→分支 demo→内嵌页签→弹层→部署"),
               ("回退在哪体现？", "MQTT 徽章+本地回放+导览兜底"),
               ("提交包内容？", "脚本+图纸+文档+报告+PPT")],
        "appendix": ["Pages 链接 + ZIP 清单 + WBS 里程碑 M1–M5"],
    },
]

for d in DECKS:
    build(d["file"] + ".pptx", d)
    build(d["lite"] + ".pptx", d, lite=True)
print("done: 6 full + 6 lite PPT in", OUT)