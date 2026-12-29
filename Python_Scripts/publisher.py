"""MQTT 发布端（项目三 G4）
主题体系：factory/workshop/telemetry（遥测）、factory/workshop/cmd（指令）、
factory/gearbox/order（MES 订单）、factory/gearbox/temp（轴承温度）。
broker 不稳自动回退本地：LocalPublisher 写 Output_Data/simulation_log.json。
"""
import json
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
BROKER = "broker.emqx.io"
PORT = 1883

TOPICS = {
    "telemetry": "factory/workshop/telemetry",
    "cmd": "factory/workshop/cmd",
    "order": "factory/gearbox/order",
    "temp": "factory/gearbox/temp",
}


class LocalPublisher:
    """broker 不可达时的回退发布器：消息落盘 simulation_log.json"""

    def __init__(self, path):
        self.path = path
        self.messages = []

    def publish(self, topic, payload):
        self.messages.append({"ts": round(time.time(), 3), "topic": topic,
                              "payload": payload})

    def flush(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with open(self.path, "w", encoding="utf-8") as fh:
            json.dump(self.messages, fh, ensure_ascii=False, indent=2)
        return len(self.messages)


def get_publisher(log_path):
    """优先真 broker；连接失败回退 LocalPublisher"""
    try:
        import paho.mqtt.client as mqtt
        client = mqtt.Client()
        client.connect(BROKER, PORT, 5)
        client.loop_start()

        class MqttPublisher:
            def publish(self, topic, payload):
                client.publish(topic, json.dumps(payload, ensure_ascii=False))

        return MqttPublisher(), True
    except Exception as exc:
        print("broker 回退本地：%s" % exc)
        return LocalPublisher(log_path), False


def main():
    out = BASE / "Output_Data"
    schedule = json.load(open(out / "schedule_result.json", encoding="utf-8"))
    order = json.load(open(out / "gearbox_order.json", encoding="utf-8"))
    calc = json.load(open(out / "gearbox_calc_default.json", encoding="utf-8"))
    layout = json.load(open(out / "layout.json", encoding="utf-8"))

    pub, online = get_publisher(out / "simulation_log.json")
    pub.publish(TOPICS["order"], {"orderId": order["orderId"], "m": order["module"],
                                  "z1": order["z1"], "z2": order["z2"],
                                  "ratio": calc["ratio"], "a": calc["centerDistance"]})
    for wp in layout["journey"]:
        pub.publish(TOPICS["telemetry"], {"stage": wp,
                                          "pos": layout["waypoints"].get(wp)})
    for step in schedule["steps"]:
        pub.publish(TOPICS["telemetry"], {"task": step["id"], "machine": step["machine"],
                                          "start": step["start"], "end": step["end"]})
    pub.publish(TOPICS["temp"], {"bearing": "front", "tempC": 84.0, "alarm": True})
    if isinstance(pub, LocalPublisher):
        n = pub.flush()
        print("本地回退落盘 %d 条遥测" % n)
    else:
        time.sleep(1.0)
        print("broker 在线发布完成")


if __name__ == "__main__":
    main()