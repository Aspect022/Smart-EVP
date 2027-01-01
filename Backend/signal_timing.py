"""
signal_timing.py: how early should the next light turn green?
=============================================================
Looks up the trigger distance that signal_sim.py measured for the current
traffic and the speed of the ambulance. No model is trained: the table comes
from simulated junctions, and the result is published with the waiting times
behind it, so the control room can see what each choice costs.

Subscribes to:
  smartevp/traffic/level    traffic, 0.0 (empty) to 1.0 (full), from the slider in the control room
  smartevp/ambulance/gps    for the speed
Publishes to:
  smartevp/signal/timing    trigger distance and simulated waiting times
"""
import json
import logging
import time

import paho.mqtt.client as mqtt

from config import Config
from signal_sim import FIXED_TRIGGER_M, load_policy, look_up

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("SmartEVP.Timing")

policy = load_policy()
state = {"traffic": 0.5, "speed_kmh": 40.0}
last_published = None


def decide(traffic, speed_kmh):
    case = look_up(policy, traffic, speed_kmh)
    return {
        "trigger_distance_m": case["trigger_m"],
        "fixed_trigger_m": FIXED_TRIGGER_M,
        "traffic": round(traffic, 2),
        "simulated": {
            name: {"wait_s": case[name]["wait_s"], "others_s": case[name]["others_s"]}
            for name in ("none", "fixed", "best")
        },
        "runs_per_case": policy["runs_per_case"],
    }


def publish(client):
    global last_published
    decision = decide(state["traffic"], state["speed_kmh"])
    if decision == last_published:
        return
    last_published = decision
    message = json.dumps({**decision, "ts": int(time.time() * 1000)})
    client.publish("smartevp/signal/timing", message, qos=1, retain=True)
    logger.info("Traffic %.0f%%: open the light %d m ahead", decision["traffic"] * 100, decision["trigger_distance_m"])


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code != 0:
        logger.error("MQTT connection failed (rc=%s)", reason_code)
        return
    client.subscribe("smartevp/traffic/level")
    client.subscribe("smartevp/ambulance/gps")
    publish(client)


def on_message(client, userdata, msg):
    try:
        payload = json.loads(msg.payload.decode())
        if msg.topic == "smartevp/traffic/level":
            state["traffic"] = max(0.0, min(1.0, float(payload.get("level", 0.5))))
        elif payload.get("speed"):
            state["speed_kmh"] = 0.3 * float(payload["speed"]) + 0.7 * state["speed_kmh"]
        publish(client)
    except Exception as e:
        logger.error("Could not read %s: %s", msg.topic, e)


if __name__ == "__main__":
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(Config.MQTT_BROKER, Config.MQTT_PORT, 60)
    client.loop_forever()
