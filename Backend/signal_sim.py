"""
signal_sim.py: when should a traffic light turn green for an ambulance?
======================================================================
A small queue model of one signalled junction. It measures how long the
ambulance waits, and how much longer everyone else waits, when the light
changes at different distances.

    python signal_sim.py          # measure every case and write signal_policy.json

Model (one lane per direction, all numbers are assumptions you can change below):
  - A fixed 90 second cycle, as in the README.
  - Cars arrive at random. At full traffic the road is at 95% of what its green can carry.
  - A queued car takes 7 m of road, and one leaves every 2 seconds on green.
  - The ambulance drives at its own speed until it meets the queue. Then it waits in it.
    Real drivers make way for a siren, so real waits can be shorter.
  - When the ambulance is closer than the trigger distance, its road gets green
    (after the yellow) and keeps it until the ambulance has passed.

The policy is the shortest trigger distance that is within 1 second of the best
average wait. Changing the light any earlier only holds up the cross road.
"""

import json
import os

import numpy as np

CYCLE_S = 90
GREEN_S = 41            # green for the ambulance's road, per cycle
CHANGE_S = 4            # yellow and all red
CAR_M = 7
CARS_PER_S = 0.5        # one car every 2 seconds on green
START_LOST_S = 2        # before the first car moves
WARM_UP_S = 360         # lets the queues build before the ambulance appears
START_M = 1600
AFTER_S = 240           # other drivers' waits are counted until this long after
DT = 0.5

TRIGGERS = np.arange(100, 1501, 50)
DENSITIES = [round(i / 10, 1) for i in range(11)]
SPEEDS = [20, 30, 40, 50, 60]
FIXED_TRIGGER_M = 500
RUNS = 300

POLICY_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "signal_policy.json")


def simulate(density, speed_kmh, triggers, runs=RUNS, seed=7):
    """Return (ambulance wait, cars' total wait, seconds of forced green), one row per trigger, one column per run.

    A trigger of 0 never changes the light. Every trigger sees the same traffic.
    """
    rng = np.random.default_rng(seed)
    triggers = np.asarray(triggers, dtype=float)[:, None]
    shape = (len(triggers), runs)
    speed = speed_kmh / 3.6
    arrive = 0.95 * CARS_PER_S * (GREEN_S - START_LOST_S) / CYCLE_S * (0.03 + 0.97 * density)
    offset = rng.uniform(0, CYCLE_S, runs)

    main = np.zeros(shape)          # cars queued on the ambulance's road
    cross = np.zeros(shape)         # cars queued on the cross road
    clock = np.tile(offset, (len(triggers), 1))
    main_green_for = np.zeros(shape)
    cross_green_for = np.zeros(shape)
    forcing = np.zeros(shape, bool)
    changing = np.zeros(shape)      # seconds of yellow left when the light is forced
    distance = np.full(shape, float(START_M))
    ahead = np.full(shape, np.nan)  # cars in front once the ambulance is in the queue
    crossed = np.full(shape, np.nan)
    forced_s = np.zeros(shape)
    waits = np.zeros(shape)

    drive_s = START_M / speed
    total = WARM_UP_S + drive_s + 400 + AFTER_S
    for step in range(int(total / DT)):
        t = step * DT - WARM_UP_S
        phase = clock % CYCLE_S
        main_on = phase < GREEN_S
        cross_on = (phase >= GREEN_S + CHANGE_S) & (phase < CYCLE_S - CHANGE_S)

        started = t >= 0
        waiting = started & np.isnan(crossed)
        begin = waiting & (distance <= triggers) & (triggers > 0) & ~forcing
        changing = np.where(begin, np.where(main_on, 0, CHANGE_S), changing)
        forcing |= begin

        green_main = np.where(forcing, changing <= 0, main_on)
        green_cross = ~forcing & cross_on
        changing = np.maximum(changing - DT, 0)
        forced_s += forcing * DT

        main_green_for = np.where(green_main, main_green_for + DT, 0)
        cross_green_for = np.where(green_cross, cross_green_for + DT, 0)
        main_out = np.where(main_green_for > START_LOST_S, CARS_PER_S * DT, 0)
        cross_out = np.where(cross_green_for > START_LOST_S, CARS_PER_S * DT, 0)

        # Cars that join behind the ambulance do not delay it, so its place in the queue is kept apart.
        new = rng.poisson(arrive * DT, (2, runs))
        in_queue = ~np.isnan(ahead) & np.isnan(crossed)
        ahead = np.where(in_queue, np.maximum(ahead - main_out, 0), ahead)
        main = np.maximum(main + new[0] - main_out, 0)
        cross = np.maximum(cross + new[1] - cross_out, 0)

        if started:
            moving = np.isnan(ahead) & np.isnan(crossed)
            distance = np.where(moving, distance - speed * DT, distance)
            joins = moving & (distance <= main * CAR_M) & ((main > 0.5) | (distance <= 0))
            ahead = np.where(joins, main, ahead)
            distance = np.where(in_queue, np.minimum(distance, ahead * CAR_M), distance)
            # It crosses once nothing is in front of it and the light is green.
            goes = np.isnan(crossed) & ~np.isnan(ahead) & (ahead <= 0.01) & green_main
            crossed = np.where(goes, t, crossed)
            # Hand the light back: the cross road gets a full green next.
            released = goes & forcing
            clock = np.where(released, GREEN_S - DT, clock)
            forcing &= ~goes
            waits += (main + cross) * DT
        clock = np.where(forcing, clock, clock + DT)

    wait = np.maximum(np.where(np.isnan(crossed), total - WARM_UP_S, crossed) - drive_s, 0)
    return wait, waits, forced_s


def measure(density, speed_kmh, runs=RUNS):
    """Average results for no help, the fixed rule and the best trigger distance."""
    wait, waits, forced = simulate(density, speed_kmh, [0, *TRIGGERS], runs)
    wait_s = wait.mean(axis=1)
    others = (waits - waits[0]).mean(axis=1)
    best = int(np.argmax(wait_s[1:] <= wait_s[1:].min() + 1)) + 1
    fixed = int(np.where(TRIGGERS == FIXED_TRIGGER_M)[0][0]) + 1

    def row(i):
        return {"wait_s": round(float(wait_s[i]), 1), "others_s": round(float(others[i])), "green_s": round(float(forced[i].mean()), 1)}

    return {"trigger_m": int(TRIGGERS[best - 1]), "best": row(best), "fixed": row(fixed), "none": row(0)}


def build_policy(runs=RUNS):
    return {
        "made_by": "signal_sim.py",
        "runs_per_case": runs,
        "densities": DENSITIES,
        "speeds_kmh": SPEEDS,
        "cases": [[measure(d, v, runs) for v in SPEEDS] for d in DENSITIES],
    }


def load_policy(path=POLICY_PATH):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def look_up(policy, density, speed_kmh):
    """The measured case nearest to this traffic and speed."""
    d = min(range(len(policy["densities"])), key=lambda i: abs(policy["densities"][i] - density))
    v = min(range(len(policy["speeds_kmh"])), key=lambda i: abs(policy["speeds_kmh"][i] - speed_kmh))
    return policy["cases"][d][v]


if __name__ == "__main__":
    result = build_policy()
    with open(POLICY_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f)
    print("traffic  trigger   wait: none / fixed 500 m / best   extra waiting for others: fixed / best")
    for density, cases in zip(result["densities"], result["cases"]):
        c = cases[SPEEDS.index(40)]
        print(f"{density:6.0%}  {c['trigger_m']:5d} m   {c['none']['wait_s']:6.1f} / {c['fixed']['wait_s']:5.1f} / {c['best']['wait_s']:5.1f} s"
              f"        {c['fixed']['others_s']:6d} / {c['best']['others_s']:6d} s")
