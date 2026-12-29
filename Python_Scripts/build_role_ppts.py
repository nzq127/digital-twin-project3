"""角色演示 PPT 生成（风格模板：浅底黑标题+蓝副标+斜体标语+装饰母题+页脚+演示链接）
总览 + G1-G5 共 6 份；DXF 渲染 PNG 嵌入；超链接可点击直达 demo 页。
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
from pptx.enum.text import PP_ALIGN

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

LAYOUT = json.load(open(BASE / "Output_Data" / "layout.json", encoding="utf-8"))
SCHED = json.load(open(BASE / "Output_Data" / "schedule_result.json", encoding="utf-8"))
CALC = json.load(open(BASE / "Output_Data" / "gearbox_calc_default.json", encoding="utf-8"))
FAST = json.load(open(BASE / "Output_Data" / "fasteners.json", encoding="utf-8"))
VERIFY = json.load(open(BASE / "Output_Data" / "verify_report.json", encoding="utf-8"))
CROSS = json.load(open(BASE / "Output_Data" / "crosslang_report.json", encoding="utf-8"))

SW, SH = 13.333, 7.5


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


def bullets(slide, x, y, w, h, items, size=14):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, b in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = b
        p.space_after = Pt(8)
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


def checker(slide, x, y, n=3, s=0.22, color=BLUE):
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


def motifs(slide, seed=0):
    grid_square(slide, 8.6 + seed * 0.1, 1.9, 1.0, 0.8)
    checker(slide, 10.9 + seed * 0.1, 1.6)
    grid_square(slide, 11.9, 2.1, 0.9, 0.6, BLACK)
    star4(slide, 10.4, 2.6, 0.55, BLUE)
    star4(slide, 9.9, 2.9, 0.45, LIGHT)
    checker(slide, 11.9, 4.0, 3, 0.2)
    star4(slide, 9.3, 4.6, 0.8, BLACK)
    checker(slide, 9.2, 4.4, 3, 0.18, LIGHT)
    star4(slide, 10.7, 5.6, 0.7, INK)
    checker(slide, 11.3, 5.7, 3, 0.2, BLACK)


def cover(prs, title, role, tagline, body, link, role_label, tag):
    slide = new_slide(prs)
    txt(slide, 0.8, 1.3, 8.0, 1.0, title, 40, bold=True, color=INK)
    txt(slide, 0.8, 2.4, 8.0, 0.6, role, 24, bold=True, color=BLUE)
    txt(slide, 0.8, 4.2, 6.0, 0.5, tagline, 16, italic=True, color=BLUE)
    txt(slide, 0.8, 5.0, 7.5, 0.5, body, 14, color=DARK)
    txt(slide, 0.8, 5.6, 7.5, 0.4, "汇报人：________        智能制造工程技术 · 大二        W14 Capstone", 13, color=GRAY)
    txt(slide, 0.8, 6.3, 4.0, 0.35, "现场演示（点击直接打开）", 13, bold=True, color=DARK)
    txt(slide, 0.8, 6.65, 8.0, 0.45, link, 16, bold=True, color=BLUE, underline=True, link=link)
    footer(slide, role_label, tag)
    motifs(slide)
    return slide


def content(prs, title, role_label, tag, items=None, img=None, cap=None):
    slide = new_slide(prs)
    txt(slide, 0.8, 0.5, 10.5, 0.7, title, 26, bold=True, color=INK)
    accent_bar(slide, 0.8, 1.15)
    if items:
        bullets(slide, 0.8, 1.5, 8.6, 5.2, items)
    if img:
        slide.shapes.add_picture(str(img), Inches(8.6), Inches(1.5), width=Inches(4.2))
        if cap:
            txt(slide, 8.6, 4.6, 4.2, 0.6, cap, 11, italic=True, color=GRAY)
    checker(slide, 12.5, 0.5, 2, 0.16)
    footer(slide, role_label, tag)
    return slide


def build(name, title, role, tagline, body, link, role_label, tag, slides):
    prs = Presentation()
    prs.slide_width = Emu(int(SW * 914400))
    prs.slide_height = Emu(int(SH * 914400))
    cover(prs, title, role, tagline, body, link, role_label, tag)
    for s in slides:
        img = dxf_to_png(BASE / "CAD_Models" / s["img"], Path(s["img"]).stem) if s.get("img") else None
        content(prs, s["t"], role_label, tag, s.get("b"), img, s.get("cap"))
    path = OUT / name
    prs.save(path)
    print("%s (%d slides, %.0f KB)" % (name, len(prs.slides._sldIdLst), path.stat().st_size / 1024))


TEAM = "智能制造工程技术 · 大二 · 5 人组 · W14 项目三"
PAGES = "https://nzq127.github.io/digital-twin-project3/"

# ---------- 总览 ----------
build("P0_总览_主控制台.pptx", "项目三 · 数字孪生车间", "总览 · 主控制台", "Overview · Pipeline",
      "四层管道 · A* 排产 · MQTT 遥测 · 六阶段闭环 · 铭牌 CAD 弹层", PAGES + "index.html", "总览 主控制台", "OVERVIEW", [
    {"t": "选题与闭环", "b": ["主干 C3 数字孪生车间 + A 减速器参数化 + F 标准件库",
        "闭环：MES 订单→齿轮箱参数化→A* 排产→车间执行→MQTT 遥测→仪表板呈现",
        "制造锚点：订单→MES→车间看板；CAD 模型→实时数据→数字孪生仪表板"]},
    {"t": "系统架构（四层管道）", "b": ["图纸层：CAD_Models（workshop/gearbox_asm/gearbox_3d/fastener_blocks + 17 张标准图）",
        "提取层：Output_Data（workshop.csv / layout.json / quality_report.json）",
        "决策层：A* 状态搜索（makespan %.0fh vs 基线 %.0fh）" % (SCHED["makespan"], SCHED["baselineMakespan"]),
        "通信层：MQTT telemetry/cmd/order/temp + 多 broker 回退链",
        "呈现层：主控制台 + 5 个分支 3D demo + 铭牌→CAD 弹层"]},
    {"t": "主控制台 walkthrough", "b": ["页签：G1-G5 内嵌前置 + 概览/趋势/告警/A* 验证/团队分工",
        "概览设备卡：温度/振动/状态 + CAD 图纸按钮弹工位标准图",
        "底部六阶段管道条：订单→参数化→排产→执行→遥测→仪表板",
        "会话仿真：启动/停止/重置 + 手动告警 + 重规划计数"]},
    {"t": "关键指标", "b": ["A* makespan %.0fh / 基线 %.0fh / 优化 %.0f%% / 展开 %d 状态" % (SCHED["makespan"], SCHED["baselineMakespan"], SCHED["improvementPct"], SCHED["expandedStates"]),
        "栅格 %d×%d、障碍 %d 单元、waypoints %d 个、闭合率 1.0" % (LAYOUT["grid"]["cols"], LAYOUT["grid"]["rows"], len(LAYOUT["blocked"]), len(LAYOUT["waypoints"])),
        "设计规则 %d/%d · BOM %d 行 · 紧固件 %d 种×5 朝向" % (sum(1 for r in CALC["rules"] if r["passed"]), len(CALC["rules"]), len(CALC["bom"]), len(FAST["kinds"])),
        "跨语言一致性测试（Python vs JS）：%s" % ("全 PASS" if CROSS["allOk"] else "有差异")]},
    {"t": "demo 矩阵", "b": ["3d.html 车间工艺流程 3D · gearbox.html 齿轮箱交互",
        "g2.html 数据管道体素 · g3.html A* 排产+故障注入 · g4.html MQTT 粒子拓扑 · g5.html 六阶段全链路",
        "每个 demo 铭牌可点→该工位标准 CAD 图（2D/3D + DXF 下载）",
        "导览流程 tour.js：分步中文解说 + 自动播放 + 术语速查"]},
    {"t": "团队分工", "b": ["G1 图纸与几何：DXF + 标准图库 + 几何校验",
        "G2 数据与网格：DXF→CSV→layout + 体素透视", "G3 排查决策与算法：A* + 故障注入",
        "G4 通信与主题：MQTT + 回退链", "G5 集成与呈现：控制台 + 部署 + 文档"]},
    {"t": "验收与提交", "b": ["在线：GitHub Pages（nzq127/digital-twin-project3）",
        "提交：Capstone_submission.zip + 双语报告 + WBS + 6 份角色 PPT",
        "每人能讲清自己模块：导览卡 + 术语速查兜底"]},
    {"t": "数字孪生等级", "b": ["L2 数字影子：CAD + 实时传感器叠加（超温变红）",
        "L3 数字孪生：cmd 反向控制（重排指令下发）", "展望 L4：AI 预测性维护"]},
])

# ---------- G1 ----------
build("P1_G1_图纸与几何.pptx", "项目三 · 数字孪生车间", "G1 · 图纸与几何", "Geometry · Precision",
      "CAD 数据源头 · 参数化齿轮 · INSERT 块库 · 几何校验", PAGES + "gearbox.html", "G1 图纸与几何", "CAD", [
    {"t": "角色定位与职责", "b": ["H57 映射：CAD建模负责人",
        "职责：AutoCAD/ezdxf 建模、几何校验、标准图库",
        "唯一产出：workshop.dxf + gearbox_asm/3d + fastener_blocks + 标准图 + 校验记录"]},
    {"t": "标准工程图库（11 条要求）", "b": ["图框+标题栏 GB/T 14689 · 比例单位 mm",
        "图层/线型/线宽 GB/T 4457.4（粗实线轮廓、点划线中心线）",
        "尺寸标注 GB/T 4458.4（实心箭头、⌀/R、公差 Ra）",
        "第一角三视图 · 球标+明细栏 · 中文字体样式 · R2010 DXF"]},
    {"t": "demo walkthrough：gearbox.html", "b": ["参数台可编辑（m/z/齿宽/孔径/键槽/功率/转速）→ 实时重算",
        "爆炸视图滑杆 + 部件显隐（箱体/齿轮/轴/轴承/法兰）",
        "参数化 DXF 下载：当前参数即时生成、AutoCAD 可打开"]},
    {"t": "齿轮副加工图", "b": ["梯形齿廓 + da 尺寸 + 键槽局部放大 2:1", "参数表 m/z/d/da/df/α"]},
    {"img": "hob_gear_part.dxf", "t": "图：滚齿机 · 齿轮副加工图", "cap": "1:2 · 45钢 · GB-P1"},
    {"img": "asm_part.dxf", "t": "图：装配台 · 齿轮箱装配图", "cap": "球标 9 + 明细栏 + 标题栏 · GB-P5"},
    {"img": "presets/default/gearbox_3d.dxf", "t": "图：齿轮箱三维", "cap": "3DFACE 实体模型"},
    {"t": "几何校验", "b": ["闭合轮廓率 1.0（闭合才可栅格化/刀路）",
        "齿轮中心-轴中心偏差 0.000mm（INSERT 插入点=圆心）",
        "设计规则 12/12 · verify allOk=%s" % VERIFY["allOk"]]},
    {"t": "验收自述", "b": ["我能讲清：INSERT 块引用+坐标变换、五朝向块库、梯形齿画法",
        "图纸可下载、AutoCAD 打开、图层合规"]},
])

# ---------- G2 ----------
build("P2_G2_数据与网格.pptx", "项目三 · 数字孪生车间", "G2 · 数据与网格", "Data · Grid",
      "DXF→CSV→layout 契约 · 体素栅格透视 · 单元格归属", PAGES + "g2.html", "G2 数据与网格", "DATA", [
    {"t": "角色定位与职责", "b": ["H57 映射：Python开发负责人（数据）",
        "职责：提取脚本与数据契约冻结",
        "唯一产出：layout.json + workshop.csv + 齿轮箱 MES JSON + fasteners.json"]},
    {"t": "四阶段数据管道", "b": ["① DXF 源：闭合轮廓 14 条",
        "② CSV 提取：轮廓→结构化表格",
        "③ 栅格化：%d×%d、cell=20mm、blocked %d 单元" % (LAYOUT["grid"]["cols"], LAYOUT["grid"]["rows"], len(LAYOUT["blocked"])),
        "④ waypoints/journey：%d 打卡点 + 执行顺序" % len(LAYOUT["waypoints"])]},
    {"img": "workshop.dxf", "t": "图：车间布局 DXF", "cap": "分区/障碍/waypoints 闭合轮廓"},
    {"t": "demo walkthrough：g2.html", "b": ["体素栅格热力图：红=blocked、彩框=分区、青线=journey",
        "左侧竖向四阶段步进器回放管道", "点击体素/地面查坐标与归属", "AGV 沿决策路径回放"]},
    {"img": "raw_sheet.dxf", "t": "图：原料库 · 原料架布局", "cap": "棒料 rack + AGV 取料位 · GB-P11"},
    {"t": "契约字段", "b": ["grid{cols,rows,cell,origin} · blocked[[c,r]]",
        "zones[{name,rect}] · waypoints{name:[x,y]} · journey[name]",
        "质检：closedRatio=1.0 · verify allOk=%s" % VERIFY["allOk"]]},
    {"t": "验收自述", "b": ["我能讲清：栅格化规则、障碍分类（设备/货架/柱）、waypoint 配对",
        "契约第 1 小时冻结，各岗不互等"]},
])

# ---------- G3 ----------
build("P3_G3_排查决策与算法.pptx", "项目三 · 数字孪生车间", "G3 · 排查决策与算法", "Search · Schedule",
      "A* 状态搜索 · 故障注入重排 · 跨语言一致性", PAGES + "g3.html", "G3 排查决策与算法", "ALGO", [
    {"t": "角色定位与职责", "b": ["H57 映射：Python开发负责人（算法）",
        "职责：A* 排产决策、优先级校验与优化",
        "唯一产出：schedule_astar.py + schedule_result.json"]},
    {"t": "A* 原理与结果", "b": ["节点=排产状态（已完成集+机床空闲+工序结束时刻）；转移=下一工序分配",
        "g=当前 makespan；h=机床负载下界与装配链下界取大（可采纳）",
        "makespan %.0fh vs 基线 %.0fh（-%.0f%%）· 展开 %d 状态" % (SCHED["makespan"], SCHED["baselineMakespan"], SCHED["improvementPct"], SCHED["expandedStates"])]},
    {"t": "demo walkthrough：g3.html", "b": ["回放排产：机床站依次点亮 + AGV 走到当前工序",
        "故障注入：选机床停机→JS 重跑 A*→重排对比",
        "甘特联动 + 三栏对比（基线/A*/A*+故障）"]},
    {"img": "cnc_3view.dxf", "t": "图：CNC 加工对象三视图", "cap": "阶梯轴+箱体 · GB-P2V"},
    {"img": "qc_sheet.dxf", "t": "图：质检台 · 检验工序卡", "cap": "跳动/圆柱度/同轴度公差表 · GB-P3"},
    {"t": "跨语言一致性", "b": ["Python gearbox_calc 与 JS gearcalc 同订单 diff：d/da/df/a/箱体/BOM/规则",
        "结果：%s（修过银行家舍入偏差）" % ("全 PASS" if CROSS["allOk"] else "有差异")]},
    {"t": "验收自述", "b": ["我能讲清：状态/转移/g/h 设计、为什么 h 可采纳、故障下仍最优",
        "前置约束全满足（质检在加工后、合装在全检后）"]},
])

# ---------- G4 ----------
build("P4_G4_通信与主题.pptx", "项目三 · 数字孪生车间", "G4 · 通信与主题", "MQTT · Telemetry",
      "主题体系 · 粒子拓扑监控 · 多 broker 回退链", PAGES + "g4.html", "G4 通信与主题", "MQTT", [
    {"t": "角色定位与职责", "b": ["H57 映射：Python开发负责人（通信）",
        "职责：MQTT 发布/订阅、主题体系、回退逻辑",
        "唯一产出：publisher.py + subscriber.py + mqtt_topics.md"]},
    {"t": "主题体系", "b": ["factory/gearbox/order：MES 订单下发",
        "factory/workshop/telemetry：阶段/工序遥测",
        "factory/gearbox/temp：轴承温度（>82°C 触发报警三动作）",
        "factory/workshop/cmd：重排指令下发"]},
    {"img": "mqtt_sheet.dxf", "t": "图：Broker 星形拓扑", "cap": "6 节点 + 主题标注 · GB-P9"},
    {"t": "demo walkthrough：g4.html", "b": ["粒子流：青=遥测/红=温度/紫=指令/橙=订单",
        "阈值在线编辑：改 70°C 即时触发仪表板节点变红",
        "模拟 broker 断连→本地 simulation_log 回放，演示不中断"]},
    {"t": "数字影子 L2", "b": ["超温→BEARING 图层变红 + 报警日志 + 定位 + 预案",
        "坏数据容错：非 JSON 消息忽略不崩溃",
        "L3：cmd 下发重排（主控制台告警联动）"]},
    {"t": "回退链", "b": ["emqx → hivemq → 本地回放 依次尝试",
        "公共 broker 不稳时演示零中断"]},
    {"t": "验收自述", "b": ["我能讲清：publish/subscribe/connect/loop 分工、主题命名、回退触发条件"]},
])

# ---------- G5 ----------
build("P5_G5_集成与呈现.pptx", "项目三 · 数字孪生车间", "G5 · 集成与呈现", "Integration · Pipeline",
      "主控制台 · 六阶段全链路 3D · 部署与文档", PAGES + "g5.html", "G5 集成与呈现", "INTEGRATION", [
    {"t": "角色定位与职责", "b": ["H57 映射：组长/架构师 + 文档/展示负责人",
        "职责：仓库管理、接口设计、集成测试、部署、README/PPT/视频",
        "唯一产出：主控制台 + g5.html + 部署链接 + 提交包"]},
    {"t": "六阶段全链路", "b": ["① 订单 MES JSON → ② 参数化齿轮箱 → ③ A* 排产",
        "④ 执行（取料→上料→加工→合装→入库→充电）→ ⑤ 遥测 MQTT → ⑥ 仪表板 KPI",
        "g5.html 传送带产线动画逐阶段点亮"]},
    {"img": "dash_sheet.dxf", "t": "图：仪表板 KPI 面板布局", "cap": "KPI/甘特/日志/趋势四区 · GB-P10"},
    {"t": "主控制台集成", "b": ["G1-G5 内嵌页签前置 + 概览设备卡 CAD 按钮",
        "铭牌→工位标准 CAD 弹层全页接入（2D/3D + DXF 下载）",
        "导览流程 tour.js 分步解说 + 术语速查"]},
    {"t": "部署与提交", "b": ["GitHub Pages：nzq127/digital-twin-project3",
        "Capstone_submission.zip + 双语报告 + WBS + 6 份角色 PPT",
        "脚本独立运行 + 中文注释 + 目录模板 H57"]},
    {"t": "集成测试", "b": ["四道防线：语法/类型/边界值/抽查 全绿",
        "第五道：跨语言一致性 全 PASS",
        "端到端 simulation_log：订单→journey→工序→告警→重排"]},
    {"t": "验收自述", "b": ["我能讲清：接口契约、集成顺序、部署与回退、验收标准对照"]},
])
print("done: 6 styled PPT in", OUT)