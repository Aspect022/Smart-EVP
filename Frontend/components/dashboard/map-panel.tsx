"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Activity, LocateFixed, MapPinned } from "lucide-react"

import type { Corridor, Light } from "@/hooks/use-socket"

interface GPSData {
  lat: number
  lng: number
  speed: number
  timestamp: number
}

export interface TrackedAmbulance {
  id: string
  label: string
  lat: number
  lng: number
  speed: number
  status: string
  isLive?: boolean
}

interface MapPanelProps {
  gpsData: GPSData | null
  signalState: "RED" | "AMBER" | "GREEN"
  intersectionCoords: { lat: number; lng: number }
  ambulances?: TrackedAmbulance[]
  selectedAmbulanceId?: string
  activeCase?: any
  caseStatus?: string
  triggerDistance?: number
  corridor?: Corridor | null
  metresLeft?: number | null
}

const DEFAULT_INTERSECTION = { lat: 12.9716, lng: 77.5946 }
const PREEMPTION_RADIUS = 500

function getSignalColor(signalState: "RED" | "AMBER" | "GREEN") {
  if (signalState === "GREEN") return "#4ade80"
  if (signalState === "AMBER") return "#f59e0b"
  return "#ef4444"
}

function resolveAmbulances(gpsData: GPSData | null, ambulances?: TrackedAmbulance[]) {
  if (ambulances && ambulances.length > 0) return ambulances
  if (!gpsData) return []

  return [{
    id: "AMB-001",
    label: "Ambulance 01",
    lat: gpsData.lat,
    lng: gpsData.lng,
    speed: gpsData.speed,
    status: "Live route feed",
    isLive: true,
  }]
}

function getDestination(activeCase: any, fallback: { lat: number; lng: number }, caseStatus?: string) {
  const patientCoords = activeCase?.patientCoords
  const hospitalCoords = activeCase?.hospitalCoords
  const headingToHospital =
    caseStatus === "PATIENT_PICKED" ||
    caseStatus === "EN_ROUTE_HOSPITAL" ||
    caseStatus === "ARRIVING"

  if (headingToHospital && hospitalCoords?.lat && hospitalCoords?.lng) {
    return {
      coords: { lat: Number(hospitalCoords.lat), lng: Number(hospitalCoords.lng) },
      label: "Hospital",
      markerText: "H",
      showSignals: true,
    }
  }

  if (patientCoords?.lat && patientCoords?.lng) {
    return {
      coords: { lat: Number(patientCoords.lat), lng: Number(patientCoords.lng) },
      label: "Patient",
      markerText: "P",
      showSignals: false,
    }
  }

  return {
    coords: fallback,
    label: "Destination",
    markerText: "D",
    showSignals: true,
  }
}

function buildNodeMarkerHtml(label: string, background: string) {
  return `
    <div style="
      width: 38px;
      height: 38px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 999px;
      background: ${background};
      color: #ffffff;
      border: 2px solid rgba(255,255,255,0.92);
      box-shadow: 0 10px 24px rgba(15,23,42,0.28);
      font: 700 15px/1 'Segoe UI', Arial, sans-serif;
      letter-spacing: 0.08em;
    ">${label}</div>
  `
}

const LIGHT_COLORS: Record<Light["state"], string> = { WAITING: "#dc2626", OPEN: "#16a34a", PASSED: "#64748b" }

function buildSignalMarkerHtml(state: Light["state"]) {
  const size = state === "OPEN" ? 24 : 14
  return `
    <div style="
      width: ${size}px;
      height: ${size}px;
      margin: ${(24 - size) / 2}px;
      border-radius: 999px;
      background: ${LIGHT_COLORS[state]};
      border: 3px solid #ffffff;
      box-shadow: 0 2px 6px rgba(15,23,42,0.45)${state === "OPEN" ? ", 0 0 0 7px rgba(22,163,74,0.3)" : ""};
    "></div>
  `
}

function getDistanceMeters(a: { lat: number; lng: number } | null, b: { lat: number; lng: number }) {
  if (!a) return null
  const R = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)))
}

export function MapPanel({
  gpsData,
  signalState,
  intersectionCoords = DEFAULT_INTERSECTION,
  ambulances,
  selectedAmbulanceId,
  activeCase,
  caseStatus,
  triggerDistance = PREEMPTION_RADIUS,
  corridor,
  metresLeft,
}: MapPanelProps) {
  const mapRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<any>(null)
  const leafletRef = useRef<any>(null)
  const routeTrailRef = useRef<any>(null)
  const routeGuideRef = useRef<any>(null)
  const preemptionCircleRef = useRef<any>(null)
  const intersectionMarkerRef = useRef<any>(null)
  const ambulanceMarkersRef = useRef<Map<string, any>>(new Map())
  const signalMarkersRef = useRef<any[]>([])
  const lastViewKeyRef = useRef<string>("")
  const phaseRef = useRef<string>("idle")
  const [routePoints, setRoutePoints] = useState<[number, number][]>([])

  const trackedAmbulances = useMemo(
    () => resolveAmbulances(gpsData, ambulances),
    [gpsData, ambulances],
  )
  const selectedAmbulance = trackedAmbulances.find((item) => item.id === selectedAmbulanceId) ?? trackedAmbulances[0] ?? null
  const selectedCoords = selectedAmbulance ? { lat: selectedAmbulance.lat, lng: selectedAmbulance.lng } : null
  const patientCoords =
    activeCase?.patientCoords?.lat && activeCase?.patientCoords?.lng
      ? { lat: Number(activeCase.patientCoords.lat), lng: Number(activeCase.patientCoords.lng) }
      : null
  const hospitalCoords =
    activeCase?.hospitalCoords?.lat && activeCase?.hospitalCoords?.lng
      ? { lat: Number(activeCase.hospitalCoords.lat), lng: Number(activeCase.hospitalCoords.lng) }
      : null
  const destination = useMemo(
    () => getDestination(activeCase, intersectionCoords, caseStatus),
    [activeCase, intersectionCoords, caseStatus],
  )
  const lights = useMemo(() => (activeCase && corridor ? corridor.junctions : []), [activeCase, corridor])
  const nextLight = lights.find((light) => light.state !== "PASSED") ?? null
  const distanceToTarget = useMemo(
    () => getDistanceMeters(selectedCoords, destination.coords),
    [selectedCoords, destination],
  )
  const guidePath = useMemo<[number, number][]>(() => {
    if (!selectedCoords || !activeCase) return []
    const route = destination.showSignals ? activeCase.hospitalRoute : activeCase.patientRoute
    return route ?? [[selectedCoords.lat, selectedCoords.lng], [destination.coords.lat, destination.coords.lng]]
  }, [activeCase, destination, selectedCoords])

  useEffect(() => {
    if (!gpsData) return

    setRoutePoints((prev) => {
      const nextPoint: [number, number] = [gpsData.lat, gpsData.lng]
      const lastPoint = prev.at(-1)
      if (lastPoint && lastPoint[0] === nextPoint[0] && lastPoint[1] === nextPoint[1]) {
        return prev
      }
      return [...prev, nextPoint]
    })
  }, [gpsData])

  useEffect(() => {
    const currentPhase = destination.showSignals ? "hospital" : activeCase ? "patient" : "idle"
    if (phaseRef.current !== currentPhase) {
      phaseRef.current = currentPhase
      setRoutePoints([])
    }

    if (!activeCase) {
      setRoutePoints([])
    }
  }, [activeCase, destination.showSignals])

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    let cancelled = false

    const loadLeaflet = async () => {
      const L = (await import("leaflet")).default
      if (cancelled || !mapRef.current) return

      leafletRef.current = L

      const map = L.map(mapRef.current, {
        center: [destination.coords.lat, destination.coords.lng],
        zoom: 14,
        zoomControl: false,
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      })

      L.control.zoom({ position: "topleft" }).addTo(map)

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map)

      preemptionCircleRef.current = L.circle([destination.coords.lat, destination.coords.lng], {
        color: getSignalColor(signalState),
        fillColor: getSignalColor(signalState),
        fillOpacity: signalState === "GREEN" ? 0.08 : 0.04,
        radius: PREEMPTION_RADIUS,
        weight: 2,
      }).addTo(map)

      const destinationIcon = L.divIcon({
        html: buildNodeMarkerHtml(destination.markerText, "#2563eb"),
        className: "smartevp-map-icon",
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      })

      intersectionMarkerRef.current = L.marker([destination.coords.lat, destination.coords.lng], {
        icon: destinationIcon,
      }).addTo(map)

      routeTrailRef.current = L.polyline([], {
        color: "#2563eb",
        weight: 5,
        opacity: 0.9,
        lineCap: "round",
        lineJoin: "round",
        smoothFactor: 1.4,
      }).addTo(map)

      routeGuideRef.current = L.polyline([], {
        color: "#1d4ed8",
        weight: 3,
        opacity: 0.55,
        dashArray: "8 8",
        lineCap: "round",
        lineJoin: "round",
        smoothFactor: 1.2,
      }).addTo(map)

      mapInstanceRef.current = map
      window.setTimeout(() => {
        if (!cancelled && mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize(false)
        }
      }, 0)
    }

    loadLeaflet()

    return () => {
      cancelled = true
      signalMarkersRef.current.forEach((marker) => marker.remove())
      signalMarkersRef.current = []
      ambulanceMarkersRef.current.forEach((marker) => marker.remove())
      ambulanceMarkersRef.current.clear()
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const L = leafletRef.current
    const map = mapInstanceRef.current
    if (!L || !map || !preemptionCircleRef.current || !intersectionMarkerRef.current) return

    // The circle shows how close the ambulance gets before the next light opens.
    const ringColor = nextLight?.state === "OPEN" ? LIGHT_COLORS.OPEN : LIGHT_COLORS.WAITING
    if (nextLight) preemptionCircleRef.current.setLatLng([nextLight.lat, nextLight.lng])
    preemptionCircleRef.current.setRadius(triggerDistance)
    preemptionCircleRef.current.setStyle({
      color: ringColor,
      fillColor: ringColor,
      opacity: nextLight ? 1 : 0,
      fillOpacity: nextLight ? (nextLight.state === "OPEN" ? 0.2 : 0.08) : 0,
    })

    const destinationIcon = L.divIcon({
      html: buildNodeMarkerHtml(destination.markerText, "#2563eb"),
      className: "smartevp-map-icon",
      iconSize: [38, 38],
      iconAnchor: [19, 19],
    })

    intersectionMarkerRef.current.setLatLng([destination.coords.lat, destination.coords.lng])
    intersectionMarkerRef.current.setIcon(destinationIcon)

    signalMarkersRef.current.forEach((marker) => marker.remove())
    signalMarkersRef.current = lights.map((light) =>
      L.marker([light.lat, light.lng], {
        icon: L.divIcon({
          html: buildSignalMarkerHtml(light.state),
          className: "smartevp-map-icon",
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      }).addTo(map),
    )

    if (routeGuideRef.current) {
      routeGuideRef.current.setLatLngs(guidePath)
    }

    if (routeTrailRef.current) {
      routeTrailRef.current.setLatLngs(
        routePoints.map(([lat, lng]) => [lat, lng]),
      )
    }
  }, [destination, guidePath, lights, nextLight, routePoints, triggerDistance])

  useEffect(() => {
    const L = leafletRef.current
    const map = mapInstanceRef.current
    if (!L || !map) return

    const nextIds = new Set(trackedAmbulances.map((ambulance) => ambulance.id))

    ambulanceMarkersRef.current.forEach((marker, id) => {
      if (!nextIds.has(id)) {
        marker.remove()
        ambulanceMarkersRef.current.delete(id)
      }
    })

    trackedAmbulances.forEach((ambulance) => {
      const selected = ambulance.id === selectedAmbulanceId
      const bg = selected ? "#ff5a36" : ambulance.isLive ? "#dc2626" : "#7c3aed"
      const markerIcon = L.divIcon({
        html: buildNodeMarkerHtml("A", bg),
        className: "smartevp-map-icon smartevp-ambulance",
        iconSize: [selected ? 46 : 38, selected ? 46 : 38],
        iconAnchor: [selected ? 23 : 19, selected ? 23 : 19],
      })

      const existing = ambulanceMarkersRef.current.get(ambulance.id)
      if (existing) {
        existing.setLatLng([ambulance.lat, ambulance.lng])
        existing.setIcon(markerIcon)
      } else {
        const marker = L.marker([ambulance.lat, ambulance.lng], { icon: markerIcon }).addTo(map)
        ambulanceMarkersRef.current.set(ambulance.id, marker)
      }
    })
  }, [selectedAmbulanceId, trackedAmbulances])

  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || !selectedCoords) return

    const viewKey = [
      activeCase?.id ?? "idle",
      selectedAmbulanceId ?? "default",
      destination.label,
      caseStatus ?? "CALL_RECEIVED",
      guidePath.length,
    ].join(":")

    if (lastViewKeyRef.current === viewKey) return
    lastViewKeyRef.current = viewKey

    // Show the whole leg, clear of the info cards along the top.
    const bounds = [
      [selectedCoords.lat, selectedCoords.lng],
      [destination.coords.lat, destination.coords.lng],
      ...guidePath,
    ]

    const short = map.getSize().y < 520
    map.fitBounds(bounds, {
      paddingTopLeft: short ? [310, 24] : [40, 190],
      paddingBottomRight: short ? [250, 24] : [40, 32],
      animate: false,
    })
  }, [activeCase?.id, caseStatus, destination.coords.lat, destination.coords.lng, destination.label, selectedAmbulanceId, Boolean(selectedCoords), guidePath.length])

  return (
    <div className="relative h-full w-full overflow-hidden rounded-sm border border-border bg-[#dbeafe]">
      <div ref={mapRef} className="h-full w-full" />

      {selectedAmbulance && (
        <div className="absolute left-4 top-4 z-[1000] w-[280px] max-lg:hidden rounded-xl border border-white/70 bg-white/92 p-4 text-slate-900 shadow-xl backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Tracked Ambulance
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-red-500 text-xs font-bold tracking-[0.08em] text-white">A</span>
                <div>
                  <div className="text-base font-semibold">{selectedAmbulance.id}</div>
                  <div className="text-xs text-slate-500">{selectedAmbulance.label}</div>
                </div>
              </div>
            </div>
            <span className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] ${
              selectedAmbulance.isLive
                ? "bg-red-100 text-red-700"
                : "bg-violet-100 text-violet-700"
            }`}>
              {selectedAmbulance.isLive ? "Live" : "Simulated"}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-slate-100 px-3 py-2">
              <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Status</div>
              <div className="mt-1 font-medium">{selectedAmbulance.status}</div>
            </div>
            <div className="rounded-lg bg-slate-100 px-3 py-2">
              <div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Speed</div>
              <div className="mt-1 font-medium">{Math.round(selectedAmbulance.speed)} km/h</div>
            </div>
          </div>
        </div>
      )}

      <div className="absolute right-4 top-4 z-[1000] w-[220px] rounded-xl border border-white/70 bg-white/92 p-4 text-slate-900 shadow-xl backdrop-blur">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
          Route State
        </div>
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-slate-600">
              <Activity className="h-4 w-4 text-emerald-600" />
              Next light
            </span>
            <span className="font-semibold" style={{ color: nextLight?.state === "OPEN" ? "#15803d" : "#334155" }}>
              {!corridor || !nextLight ? "--" : nextLight.state === "OPEN" ? `${corridor.next} is green` : `${corridor.next} of ${corridor.total}`}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-slate-600">
              <LocateFixed className="h-4 w-4 text-blue-600" />
              Distance
            </span>
            <span className="font-semibold">{selectedAmbulance?.isLive && metresLeft != null ? `${(metresLeft / 1000).toFixed(1)} km` : distanceToTarget !== null ? `${distanceToTarget} m` : "--"}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-slate-600">
              <MapPinned className="h-4 w-4 text-red-600" />
              Destination
            </span>
            <span className="font-semibold">{destination.label}</span>
          </div>
        </div>
      </div>

    </div>
  )
}
