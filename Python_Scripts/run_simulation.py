"""端到端模拟编排（项目三 M4）
订单→齿轮箱参数化→车间取料→加工→合装→入库→充电：
串起 extract/schedule/publisher 全链路，落 simulation_log.json 供仪表板回放。
"""
import json
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent


def main():
    out = BASE / "Output_Data"
    order = json.load(open(out / "gearbox_order.json", encoding="utf-8"))
    calc = json.load(open(out / "gearbox_calc_default.json", encoding="utf-8"))
    layout = json.load(open(out / "layout.json", encoding="utf-8"))
    schedule = json.load(open(out / "schedule_result.json", encoding="utf-8"))
    fasteners = json.load(open(out / "fasteners.json", encoding="utf-8"))

    log = [{"ts": round(time.time(), 3), "topic": "factory/gearbox/order",
            "payload": {"orderId": order["orderId"], "m": order["module"],
                        "z1": order["z1"], "z2": order["z2"],
                        "ratio": calc["ratio"], "a": calc["centerDistance"]}}]
    for wp in layout["journey"]:
        log.append({"ts": round(time.time(), 3), "topic": "factory/workshop/telemetry",
                    "payload": {"stage": wp, "pos": layout["waypoints"].get(wp)}})
    for step in schedule["steps"]:
        log.append({"ts": round(time.time(), 3), "topic": "factory/workshop/telemetry",
                    "payload": {"task": step["id"], "machine": step["machine"],
                                "start": step["start"], "end": step["end"]}})
    log.append({"ts": round(time.time(), 3), "topic": "factory/gearbox/temp",
                "payload": {"bearing": "front", "tempC": 84.0, "alarm": True}})
    log.append({"ts": round(time.time(), 3), "topic": "factory/workshop/cmd",
                "payload": {"cmd": "replan", "reason": "bearing_overtemp"}})
    with open(out / "simulation_log.json", "w", encoding="utf-8") as fh:
        json.dump(log, fh, ensure_ascii=False, indent=2)
    print("端到端模拟：%d 条消息（order→journey→%d 工序→temp告警→cmd重排）"
          % (len(log), len(schedule["steps"])))
    print("紧固件库 %d 种 × %d 朝向；BOM %d 行"
          % (len(fasteners["kinds"]), len(fasteners["kinds"][0]["orientations"]),
             len(calc["bom"])))


if __name__ == "__main__":
    main()