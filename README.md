# 项目三 · 数字孪生车间路径规划（Capstone C3 · 整合 C1 紧固件库 / C2 齿轮箱参数化）

智能制造工程技术 · 大二 · 5 人组（一人一岗，AI 代劳生成、人审查）

- 在线仪表板：GitHub Pages（部署后见 Documentation/wbs.md 里程碑 M4）
- 目录模板（H57）：`CAD_Models/` `Python_Scripts/` `Output_Data/` `Documentation/`；web 演示（index.html、css/、js/）在根目录

## 交付闭环

```
MES 订单(gearbox_order) → 齿轮参数化(d=mz, da=m(z+2), df=m(z-2.5), a=m(z1+z2)/2)
  → 装配 DXF + 三维 DXF + 五张零件图 + BOM（项目二）
  → 紧固件块库 五朝向 INSERT（项目一）
  → 车间 DXF → layout.json（栅格/障碍/waypoints）
  → A* 状态搜索排产（工序优先级决策路径）→ schedule_result.json
  → MQTT 遥测/指令（broker 不稳自动回退本地回放）
  → 仪表板：车间动画 + 参数台(预设切换) + 甘特 + 紧固件库 + 日志
```

## 分支 demo 导览

| 页 | 内容 |
|----|------|
| index.html | 主控制台（会话/告警/趋势/甘特/验证/分工） |
| 3d.html | 车间工艺流程 3D（AGV + 齿轮箱模型） |
| gearbox.html | G1 齿轮箱交互：可改参数 + 参数化 DXF + 爆炸/部件显隐 |
| g2.html | G2 数据管道 3D：体素栅格 + 四阶段 + 单元格归属 |
| g3.html | G3 A* 排产 3D：回放 + 故障注入重排 |
| g4.html | G4 MQTT 3D：消息粒子 + 阈值编辑 + 回退链 |
| g5.html | G5 六阶段端到端 3D 编排 |

## 运行

```
python Python_Scripts/generate_fasteners.py
python Python_Scripts/generate_gearbox.py      # 三预设：default/heavy/fast
python Python_Scripts/generate_workshop.py
python Python_Scripts/extract_layout.py
python Python_Scripts/schedule_astar.py
python Python_Scripts/render_dxf_svg.py
python Python_Scripts/run_simulation.py
python Python_Scripts/verify_drawings.py
python Python_Scripts/publisher.py             # broker 在线发布
python Python_Scripts/subscriber.py            # 订阅 + 超温变红
python Python_Scripts/make_submission_zip.py
```

本地看仪表板：`python -m http.server 8000` 后打开 `http://localhost:8000/`。

## 文档

- WBS 与里程碑：[Documentation/wbs.md](Documentation/wbs.md)
- 接口契约：[Documentation/interface_contract.md](Documentation/interface_contract.md)
- MQTT 主题：[Documentation/mqtt_topics.md](Documentation/mqtt_topics.md)
- 报告：[Documentation/capstone_report.md](Documentation/capstone_report.md)