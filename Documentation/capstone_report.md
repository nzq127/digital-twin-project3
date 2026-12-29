# Capstone Report — 数字孪生车间路径规划系统
# Capstone Report — Digital Twin Workshop Path-Planning System

（双语标题 · H57 通用提交要求）

## 1. 选题定位

C「数字孪生工厂」主干 + A「减速器」参数化 + F「标准件库」整合：
齿轮箱 = 车间制造的产品；紧固件 = 装配标准件；仪表板 = 呈现层；闭环 = 订单→参数化→排产→执行→遥测→仪表板。

## 2. 系统架构

```
图纸层 CAD_Models（workshop/gearbox_asm/gearbox_3d/fastener_blocks，三预设）
  → 提取层 Output_Data（workshop.csv / layout.json / quality_report.json）
  → 决策层 A* 状态搜索（schedule_result.json：makespan 18h vs 基线 25h，-28%）
  → 通信层 MQTT（telemetry/cmd/order/temp，回退本地回放）
  → 呈现层 index.html 仪表板（Canvas 动画 + 预设参数台 + 甘特 + 日志）
```

## 3. 实现与验证

- 齿轮箱：三预设（m2 z24/z72、m3 z20/z60、m1.5 z18/z45）全 12/12 设计规则通过；BOM 各 11 行
- 图纸：装配图含 INSERT 紧固件块引用 + 球标明细栏 + 标题栏；三维 870 个 3DFACE；五张零件图；DXF/SVG 双格式可下载、AutoCAD 可打开
- 紧固件库：3 种 × 五朝向 = 9 块 / 15 个 INSERT 布置
- 车间：65×19 栅格、570 障碍单元、6 命名 waypoints、闭合率 1.0
- A*：makespan 18h、基线 25h、展开 404 状态、前置约束全满足
- 端到端：simulation_log.json 20 条消息（订单→阶段→工序→超温告警→重排指令）
- 数字孪生等级：L2 数字影子（超温变红）→ L3 演示（cmd 重排提示）

## 4. 技术栈

ezdxf（DXF 生成/提取/渲染）、paho-mqtt（发布/订阅/回退）、A*（排产决策）、
Canvas + WebSocket（仪表板）、GitHub Pages（部署）。

## 5. Prompt Log（要点）

1 项目理解（四大 Capstone + 分工）→ 2 分工整合 C1/C2 → 3 图纸生成（五朝向/装配/三维）→
4 数据提取（栅格/契约）→ 5 A* 排产 → 6 MQTT 回退 → 7 仪表板 → 8 校验四道防线 → 9 打包部署。
10 分支 demo：G1 齿轮箱交互 v2（可改参数 + 参数化 DXF + 3D 部件显隐/爆炸）→ 11 G2 3D 体素栅格管道透视 →
12 G3 A* 排产 3D 回放 + 故障注入重排 → 13 G4 MQTT 粒子监控 3D + 阈值编辑 + 回退链 →
14 G5 六阶段端到端 3D 编排 → 15 收尾：主控制台入口集成、跨语言一致性测试（第五道防线）、
DXF CENTER 线型、多 broker 回退、响应式面板。

## 6. 提交清单

ZIP（make_submission_zip.py）+ 本报告 + 脚本独立运行 + 中文注释 + 目录模板。