"""
gps_processor.py: follows the ambulance and opens the lights in front of it
===========================================================================
Reads the ambulance GPS from MQTT and moves it along the active route. Every
light inside the trigger distance turns green, and goes back to normal as soon
as the ambulance has passed. The distance comes from signal_timing.py.

Fail-safe: if the GPS is silent for 15 seconds while a light is open, every
light goes back to normal.
"""
import json
import logging
import threading
import time

import paho.mqtt.client as mqtt

from audit_log import log_event
from config import Config
from corridor import Corridor

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("SmartEVP.GPS")

GPS_TIMEOUT_SECONDS = 15
DEFAULT_TRIGGER_M = 500     # until signal_timing.py answers


def single_junction():
    """Used when no route is active, for example with only the ESP32 and one light."""
    return Corridor([{"lat": Config.TARGET_LAT, "lng": Config.TARGET_LNG, "at_m": 0}])


lock = threading.Lock()
corridor = single_junction()
trigger_m = DEFAULT_TRIGGER_M
last_gps_ts = None


def publish_corridor(client):
    client.publish("smartevp/corridor/status", json.dumps(corridor.snapshot()), qos=1)


def reset_signal(client, reason):
    client.publish("smartevp/signal/reset", json.dumps({"action": "RESET_RED", "reason": reason}), qos=1)


def gps_watchdog(client):
    """Without this, a light could stay green after the ambulance loses its connection."""
    while True:
        time.sleep(2)
        with lock:
            silent = last_gps_ts is not None and time.time() - last_gps_ts > GPS_TIMEOUT_SECONDS
            if not silent or not corridor.is_open():
                continue
            corridor.release()
            reset_signal(client, "gps_timeout_failsafe")
            publish_corridor(client)
        logger.warning("GPS silent for %ss. All lights are back to normal.", GPS_TIMEOUT_SECONDS)
        log_event("FAILSAFE_TRIGGERED", f"GPS silent for {GPS_TIMEOUT_SECONDS}s, lights back to normal")


def move_ambulance(client, payload):
    global last_gps_ts
    lat, lng = payload.get("lat"), payload.get("lng")
    if lat is None or lng is None:
        return
    unit = payload.get("id", "UNKNOWN")
    last_gps_ts = time.time()

    was_open, was_off_route = corridor.is_open(), corridor.off_route
    changed = corridor.update(lat, lng, trigger_m)

    client.publish("smartevp/ambulance/distance", json.dumps({
        "ambulance": unit,
        "distance_m": corridor.distance_to_next(lat, lng),
        "trigger_distance_m": trigger_m,
        "ts": int(time.time() * 1000),
    }))
    for junction, state in changed:
        if state == "OPEN":
            number = corridor.junctions.index(junction) + 1
            log_event("LIGHT_OPENED", f"Light {number} of {len(corridor.junctions)} for {unit}")
    if corridor.off_route and not was_off_route:
        log_event("OFF_ROUTE", f"{unit} left the route, lights back to normal")
    if changed or corridor.off_route != was_off_route:
        publish_corridor(client)

    if corridor.is_open() and not was_open:
        client.publish("smartevp/signal/preempt", json.dumps({
            "action": "FORCE_GREEN",
            "ambulance": unit,
            "trigger_distance_m": trigger_m,
        }), qos=1)
    elif was_open and not corridor.is_open():
        reset_signal(client, "off_route" if corridor.off_route else "passed")


def start_route(client, payload):
    global corridor
    if corridor.is_open():
        reset_signal(client, "new_route")
    route = payload.get("route")
    corridor = Corridor(payload.get("junctions", []), route) if route else single_junction()
    publish_corridor(client)


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code != 0:
        logger.error("MQTT connection failed (rc=%s)", reason_code)
        return
    for topic in ("smartevp/ambulance/gps", "smartevp/signal/timing", "smartevp/route/active"):
        client.subscribe(topic)


def on_message(client, userdata, msg):
    global trigger_m
    try:
        payload = json.loads(msg.payload.decode())
        with lock:
            if msg.topic == "smartevp/signal/timing":
                trigger_m = payload.get("trigger_distance_m", DEFAULT_TRIGGER_M)
            elif msg.topic == "smartevp/route/active":
                start_route(client, payload)
            else:
                move_ambulance(client, payload)
    except Exception as e:
        logger.error("GPS message failed: %s", e, exc_info=True)


if __name__ == "__main__":
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect(Config.MQTT_BROKER, Config.MQTT_PORT, 60)
    threading.Thread(target=gps_watchdog, args=(client,), daemon=True).start()
    client.loop_forever()
