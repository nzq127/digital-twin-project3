# WBS · 工作分解与里程碑（≥8 任务节点 + 4 里程碑 + 工时估算）

## 里程碑

| # | 里程碑 | 时间窗 | 验收标准 |
|---|--------|--------|----------|
| M1 | 契约与图纸冻结 | 1–4h | layout.json / 齿轮箱 MES JSON / 紧固件规格表字段冻结；车间+齿轮箱+紧固件 DXF 初稿 |
| M2 | 数据与算法原型 | 5–9h | layout.json 齐全；三预设齿轮箱参数化可用；A* 搜出最优工序优先级 |
| M3 | 通信与联调 | 10–14h | MQTT 主题可达（或回退落盘）；排产决策可在仪表板渲染 |
| M4 | 部署与演示 | 15–20h | 全流程本地跑通 + GitHub Pages 链接 + 演示演练 |

## 任务节点（10 个）

| ID | 任务 | 角色 | 产出 | 工时 |
|----|------|------|------|------|
| T1 | 接口契约冻结 | G2+全员 | interface_contract.md + 三份契约 JSON | 1h |
| T2 | 车间 DXF + 几何校验 | G1 | workshop.dxf + quality_report.json | 2h |
| T3 | 齿轮箱装配/三维/零件图 + BOM | G1/G2 | presets/*/gearbox_asm.dxf、gearbox_3d.dxf、part_*.dxf、BOM_*.csv | 3h |
| T4 | 紧固件块库五朝向 | G1 | fastener_blocks.dxf + fasteners.json | 1.5h |
| T5 | DXF→CSV→layout.json | G2 | workshop.csv + layout.json | 2h |
| T6 | A* 排产决策搜索 | G3 | schedule_astar.py + schedule_result.json | 3h |
| T7 | MQTT 主题 + 发布/订阅 + 回退 | G4 | publisher.py + subscriber.py + mqtt_topics.md | 2h |
| T8 | 仪表板集成 | G5 | index.html + css/ + js/（预设切换/下载/动画/日志） | 3h |
| T9 | 四道防线校验 | G3/G5+AI | verify_drawings.py + verify_report.json | 1h |
| T10 | 部署 + 提交打包 | G5 | Pages 链接 + Capstone_submission.zip | 2h |

合计 ≈ 20.5h，对齐分工表 18–20h。

## 角色映射（G1–G5 ↔ H57 四角色）

| 角色 | H57 对应 | 职责 |
|------|----------|------|
| G1 图纸与几何 | CAD建模负责人 | 车间/齿轮箱/紧固件 DXF、几何校验 |
| G2 数据与网格 | Python开发负责人 | 提取脚本与数据契约 |
| G3 排查决策与算法 | Python开发负责人 | A* 排产与校验 |
| G4 通信与主题 | Python开发负责人 | MQTT 与回退 |
| G5 集成与呈现 | 组长/架构师 + 文档/展示 | 仓库、集成、部署、文档 |

## 提交清单（H57）

- ZIP：Python_Scripts + CAD_Models + Documentation（make_submission_zip.py）
- 报告 PDF/MD：capstone_report.md（双语标题 + Prompt Log）
- 脚本可独立运行 + 中文注释