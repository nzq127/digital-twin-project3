"""MQTT 订阅端（项目三 G4）
订阅 factory/#：收 factory/gearbox/temp 超阈值(82°C) → 报警三动作：
报警（日志+阈值）、定位（轴承所在图层/INSERT）、预案（图层变红 + 重排提示）。
broker 不稳回退：回放 Output_Data/simulation_log.json 本地模拟。
"""
import json
import time
from pathlib import Path

import ezdxf

BASE = Path(__file__).resolve().parent.parent
BROKER = "broker.emqx.io"
PORT = 1883
TEMP_ALARM_C = 82.0

ALARM_LOG = []


def on_message(client, userdata, msg):
    try:
        payload = json.loads(msg.payload)
    except Exception:
        print("坏数据容错：忽略 %s" % msg.topic)
        return
    if msg.topic.endswith("/temp") and float(payload.get("tempC", 0)) > TEMP_ALARM_C:
        alarm_red_bearing()
        ALARM_LOG.append({"ts": round(time.time(), 3), "topic": msg.topic,
                          "payload": payload, "action": "bearing_red+replan_hint"})
    else:
        print("telemetry %s" % msg.topic)


def alarm_red_bearing():
    """预案动作：把装配图 BEARING 图层改红（数字影子 L2 → 孪生告警）"""
    dxf_path = BASE / "CAD_Models" / "gearbox_asm.dxf"
    doc = ezdxf.readfile(dxf_path)
    doc.layers.get("BEARING").color = 1
    n = 0
    for insert in doc.modelspace().query("INSERT"):
        if "bearing" in insert.dxf.name.lower():
            insert.dxf.color = 1
            n += 1
    doc.saveas(dxf_path)
    print("报警：轴承超温 → BEARING 图层变红，INSERT 着色 %d 处" % n)


def replay_local(log_path):
    """回退回放：本地 simulation_log.json 逐条打印，不依赖 broker"""
    msgs = json.load(open(log_path, encoding="utf-8"))
    for m in msgs:
        print("[local] %s %s" % (m["topic"], m["payload"]))
    return len(msgs)


def main():
    try:
        import paho.mqtt.client as mqtt
        client = mqtt.Client()
        client.on_message = on_message
        client.connect(BROKER, PORT, 5)
        client.subscribe("factory/#")
        print("broker 在线订阅 factory/#")
        client.loop_start()
        time.sleep(3.0)
        client.loop_stop()
    except Exception as exc:
        print("broker 回退本地回放：%s" % exc)
        n = replay_local(BASE / "Output_Data" / "simulation_log.json")
        print("回放 %d 条" % n)


if __name__ == "__main__":
    main()