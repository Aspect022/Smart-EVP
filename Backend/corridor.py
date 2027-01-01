"""
corridor.py: opens the traffic lights on a route, one after the other.

Each light is WAITING, then OPEN while the ambulance is inside the trigger
distance, then PASSED. It is handed back to normal traffic as soon as the
ambulance is through, because every extra second holds up the cross road.
"""
from demo_route import metres

OFF_ROUTE_M = 150       # further than this from the route, no light is touched
PASSED_BY_M = 15        # past the stop line by this much counts as through
NO_ROUTE_PASSED_M = 40


class Corridor:
    def __init__(self, junctions, route=None):
        """junctions: [{lat, lng, at_m}], at_m being metres from the start of the route.

        Without a route there is one junction, and only the straight line distance to it.
        """
        self.junctions = [{**j, "state": "WAITING"} for j in junctions]
        self.route = self._fine(route) if route else None
        self.at_m = 0.0
        self.closest = None
        self.off_route = False

    @staticmethod
    def _fine(route):
        points, total = [], 0.0
        for a, b in zip(route, route[1:]):
            length = metres(a, b)
            n = max(1, int(length // 10))
            points += [
                (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, total + length * i / n)
                for i in range(n)
            ]
            total += length
        points.append((*route[-1], total))
        return points

    def update(self, lat, lng, trigger_m):
        """Move the ambulance. Returns (junction, new state) for every change."""
        here = (lat, lng)
        if self.route:
            ahead = [p for p in self.route if p[2] >= self.at_m - 50]
            off, at = min((metres(here, p), p[2]) for p in ahead)
            self.off_route = off > OFF_ROUTE_M
            if self.off_route:
                return [(junction, "WAITING") for junction in self.release()]
            self.at_m = max(self.at_m, at)

        changed = []
        for junction in self.junctions:
            left = self._left(junction, here)
            if junction["state"] == "WAITING" and -PASSED_BY_M <= left <= trigger_m:
                junction["state"] = "OPEN"
                changed.append((junction, "OPEN"))
            if junction["state"] != "PASSED" and left < -PASSED_BY_M:
                junction["state"] = "PASSED"
                changed.append((junction, "PASSED"))
        return changed

    def _left(self, junction, here):
        """Metres to go before this junction. Negative once it is behind the ambulance."""
        if self.route:
            return junction["at_m"] - self.at_m
        distance = metres(here, (junction["lat"], junction["lng"]))
        if junction["state"] == "OPEN":
            self.closest = distance if self.closest is None else min(self.closest, distance)
            if distance > self.closest + NO_ROUTE_PASSED_M:
                return -distance
        return distance

    def release(self):
        """Give back every open light, for example when the GPS goes silent."""
        opened = [j for j in self.junctions if j["state"] == "OPEN"]
        for junction in opened:
            junction["state"] = "WAITING"
        return opened

    def next(self):
        """(number, junction) of the next light, or None after the last one."""
        return next(((i + 1, j) for i, j in enumerate(self.junctions) if j["state"] != "PASSED"), None)

    def distance_to_next(self, lat, lng):
        upcoming = self.next()
        if not upcoming:
            return None
        if self.route:
            return max(int(upcoming[1]["at_m"] - self.at_m), 0)
        return int(metres((lat, lng), (upcoming[1]["lat"], upcoming[1]["lng"])))

    def is_open(self):
        return any(j["state"] == "OPEN" for j in self.junctions)

    def snapshot(self):
        upcoming = self.next()
        return {
            "junctions": [{"lat": j["lat"], "lng": j["lng"], "state": j["state"]} for j in self.junctions],
            "total": len(self.junctions),
            "passed": sum(j["state"] == "PASSED" for j in self.junctions),
            "next": upcoming[0] if upcoming else None,
            "off_route": self.off_route,
        }
