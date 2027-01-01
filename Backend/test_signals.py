"""python -m pytest test_signals.py"""
from corridor import Corridor
from demo_route import load_junctions, load_route, metres, plan_drive
from hospital_selector import HOSPITALS_DB
from signal_sim import measure

ROUTE = load_route("H001", None, None)
LIGHTS = load_junctions("H001")


def test_every_light_opens_once_and_is_handed_back():
    corridor = Corridor(LIGHTS, ROUTE)
    changes = [
        (junction["at_m"], state)
        for lat, lng, _ in plan_drive(ROUTE, 400)
        for junction, state in corridor.update(lat, lng, 300)
    ]
    assert len(LIGHTS) == 14
    for light in LIGHTS:
        assert [state for at, state in changes if at == light["at_m"]] == ["OPEN", "PASSED"]
    assert not corridor.is_open() and corridor.next() is None


def test_a_light_is_not_open_long_after_the_ambulance():
    corridor = Corridor(LIGHTS, ROUTE)
    for lat, lng, _ in plan_drive(ROUTE, 1000):
        corridor.update(lat, lng, 200)
        for light in corridor.junctions:
            if light["state"] == "OPEN":
                assert -15 <= light["at_m"] - corridor.at_m <= 200


def test_leaving_the_route_gives_the_lights_back():
    corridor = Corridor(LIGHTS, ROUTE)
    first = (LIGHTS[0]["lat"], LIGHTS[0]["lng"])
    near = next(p for p in plan_drive(ROUTE, 400) if metres(p, first) < 200)
    corridor.update(near[0], near[1], 300)
    assert corridor.is_open()
    corridor.update(near[0] + 0.01, near[1] + 0.01, 300)
    assert corridor.off_route and not corridor.is_open()


def test_one_junction_without_a_route():
    corridor = Corridor([{"lat": 12.9716, "lng": 77.5946, "at_m": 0}])
    states = []
    for step in range(-60, 61):
        corridor.update(12.9716 + step * 0.0001, 77.5946, 300)
        states.append(corridor.junctions[0]["state"])
    assert states[0] == "WAITING" and states[60] == "OPEN" and states[-1] == "PASSED"


def test_every_hospital_has_a_road_and_lights():
    for hospital in HOSPITALS_DB:
        route = load_route(hospital["id"], None, None)
        assert len(route) > 20, hospital["id"]
        assert metres(route[-1], (hospital["lat"], hospital["lng"])) < 600, hospital["id"]
        assert load_junctions(hospital["id"]), hospital["id"]


def test_heavy_traffic_needs_an_earlier_green():
    light, heavy = measure(0.1, 40, runs=120), measure(1.0, 40, runs=120)
    assert light["trigger_m"] < heavy["trigger_m"]
    for case in (light, heavy):
        assert case["best"]["wait_s"] < case["none"]["wait_s"] / 5
