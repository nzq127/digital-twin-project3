# 接口契约（M1 冻结字段）

## layout.json（车间栅格契约）

| 字段 | 类型 | 说明 |
|------|------|------|
| grid.cols / grid.rows | int | 栅格列/行数（cell=20mm） |
| grid.cell | float | 栅格边长 mm |
| grid.origin | [x,y] | 栅格原点（DXF 坐标） |
| blocked | [[c,r],...] | 障碍栅格单元（设备/货架/柱） |
| zones | [{name, rect:[x0,y0,x1,y1]}] | 可通行分区（原料库/CNC/装配/成品/充电） |
| waypoints | {name:[x,y]} | 命名锚点（取料/上料/加工/合装/入库/充电） |
| journey | [name,...] | 执行顺序（决策路径的地理骨架） |

## 齿轮箱 MES JSON（gearbox_order_*.json）

orderId / module / z1 / z2 / faceWidth / bore / keyway{width,depth} /
inputPowerKw / inputRpm / quantity（正整数，字符串即断管道）

## 紧固件规格表（fasteners.json）

kinds[]：kind / gb / dims / orientations[上,下,左,右,朝图纸] / blocks{side,end}

## schedule_result.json（A* 排产契约）

makespan / baselineMakespan / improvementPct / expandedStates /
steps[{id,name,machine,dur,start,end}] / baseline[] / gantt[{machine,bars[]}]

## 校验契约

- quality_report.json：closedRatio=1.0（闭合轮廓才可栅格化/刀路）
- verify_report.json：allOk=true（图层/块/INSERT/3DFACE/BOM 抽查）