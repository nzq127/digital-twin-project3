# MQTT 主题体系（项目三 G4）

broker：broker.emqx.io:1883（TCP）/ wss broker.emqx.io:8081（仪表板 WebSocket）
回退：broker 不可达 → LocalPublisher 落盘 Output_Data/simulation_log.json，仪表板回放

| 主题 | 方向 | 载荷 | 用途 |
|------|------|------|------|
| factory/gearbox/order | 发布 | {orderId,m,z1,z2,ratio,a} | MES 订单下发 |
| factory/workshop/telemetry | 发布 | {stage,pos} 或 {task,machine,start,end} | 车间阶段/工序遥测 |
| factory/gearbox/temp | 发布 | {bearing,tempC,alarm} | 轴承温度；>82°C 触发变红+报警三动作 |
| factory/workshop/cmd | 发布/订阅 | {cmd,replan,reason} | 指令下发与重排触发 |

订阅端 factory/#：坏数据（非 JSON）忽略不崩溃；超温动作 = 报警（日志）+ 定位（BEARING 图层/INSERT）+ 预案（图层变红 + replan 提示）。