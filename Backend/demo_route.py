"""Route helpers for the simulated ambulance journey.

Road geometry in routes/ comes from OpenStreetMap (ODbL) via OSRM. A hospital
without a saved route gets a straight line from the patient.
"""
import json
import math
import os

from config import Config

ROUTES_DIR = os.path.join(Config.BASE_DIR, "routes")
AVERAGE_SPEED_KMH = 38


def metres(a, b):
    p = math.radians
    x = (math.sin(p(b[0] - a[0]) / 2) ** 2
         + math.cos(p(a[0])) * math.cos(p(b[0])) * math.sin(p(b[1] - a[1]) / 2) ** 2)
    return 2 * 6371000 * math.asin(math.sqrt(x))


def load_route(name, start, end):
    path = os.path.join(ROUTES_DIR, f"{name}.json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return [list(start), list(end)]


def plan_drive(route, steps, junction):
    """Split a route into evenly timed steps, slower near the junction so the signal change is visible.

    Returns (lat, lng, metres_left) tuples.
    """
    fine = []
    for a, b in zip(route, route[1:]):
        parts = max(1, int(metres(a, b) // 15))
        fine += [(a[0] + (b[0] - a[0]) * i / parts, a[1] + (b[1] - a[1]) * i / parts) for i in range(parts)]
    fine.append(tuple(route[-1]))

    lengths = [metres(a, b) for a, b in zip(fine, fine[1:])]
    cost, left = [0.0], [sum(lengths)]
    for point, length in zip(fine, lengths):
        cost.append(cost[-1] + length * (3.5 if metres(point, junction) < 900 else 1))
        left.append(max(left[-1] - length, 0))

    result, i = [], 0
    for step in range(steps + 1):
        target = cost[-1] * step / steps
        while i < len(cost) - 1 and cost[i] < target:
            i += 1
        result.append((*fine[i], left[i]))
    return result


def eta_seconds(metres_left):
    return int(metres_left / (AVERAGE_SPEED_KMH / 3.6))
