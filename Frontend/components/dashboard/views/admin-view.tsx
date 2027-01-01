"use client"

import { useEffect, useMemo, useState } from "react"
import {
  Ambulance,
  LocateFixed,
  Radio,
  Shield,
  Wifi,
} from "lucide-react"

import { MapPanel, type TrackedAmbulance } from "@/components/dashboard/map-panel"
import { SignalTimingPanel } from "@/components/dashboard/signal-timing"
import type { Corridor, Hospital, SignalTiming } from "@/hooks/use-socket"

interface AdminViewProps {
  gps: any
  signal: "RED" | "AMBER" | "GREEN"
  latency: number | null
  activeCase: any | null
  caseStatus: string
  medicalBrief: any | null
  transcript: string
  auditLog: any[]
  connected: boolean
  preemptionCount: number
  intersectionCoords: { lat: number; lng: number }
  handleStartDemo: () => Promise<void>
  signalTiming: SignalTiming | null
  corridor: Corridor | null
  metresLeft: number | null
  trafficDensity: number
  onDensityChange: (density: number) => void
  selectedHospital?: Hospital | null
}

export function AdminView({
  gps,
  signal,
  latency,
  activeCase,
  caseStatus,
  medicalBrief,
  transcript,
  auditLog,
  connected,
  preemptionCount,
  intersectionCoords,
  handleStartDemo,
  signalTiming,
  corridor,
  metresLeft,
  trafficDensity,
  onDensityChange,
  selectedHospital,
}: AdminViewProps) {
  const [audioRunning, setAudioRunning] = useState(false)
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState("AMB-001")
  const [fleetTick, setFleetTick] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFleetTick((value) => value + 1)
    }, 1800)

    return () => window.clearInterval(timer)
  }, [])

  const trackedAmbulances = useMemo<TrackedAmbulance[]>(() => {
    const liveBase = gps ?? {
      lat: intersectionCoords.lat - 0.0065,
      lng: intersectionCoords.lng - 0.008,
      speed: 36,
    }
    const t = fleetTick

    return [
      {
        id: "AMB-001",
        label: "Unit Alpha",
        lat: liveBase.lat,
        lng: liveBase.lng,
        speed: liveBase.speed ?? 36,
        status: activeCase ? "Assigned to active case" : "Patrolling live route",
        isLive: true,
      },
      {
        id: "AMB-204",
        label: "Unit Bravo",
        lat: intersectionCoords.lat - 0.022 + Math.sin(t / 3) * 0.0009,
        lng: intersectionCoords.lng - 0.034 + Math.cos(t / 4) * 0.0012,
        speed: 34,
        status: "North approach patrol",
      },
      {
        id: "AMB-315",
        label: "Unit Charlie",
        lat: intersectionCoords.lat + 0.006 + Math.sin(t / 5) * 0.0007,
        lng: intersectionCoords.lng + 0.045 + Math.cos(t / 3) * 0.001,
        speed: 28,
        status: "Hospital standby",
      },
      {
        id: "AMB-442",
        label: "Unit Delta",
        lat: intersectionCoords.lat - 0.045 + Math.sin(t / 4) * 0.0008,
        lng: intersectionCoords.lng - 0.012 + Math.cos(t / 5) * 0.0008,
        speed: 31,
        status: "Outer ring response",
      },
    ]
  }, [activeCase, fleetTick, gps, intersectionCoords])

  const selectedAmbulance =
    trackedAmbulances.find((item) => item.id === selectedAmbulanceId) ?? trackedAmbulances[0]



  const adminStatusCards = useMemo(() => {
    return [
      {
        label: "Network",
        value: connected ? "Linked" : "Offline",
        tone: connected ? "text-green" : "text-red",
      },
      {
        label: "Lights",
        value: activeCase && corridor ? `${corridor.passed} of ${corridor.total} passed` : "Normal",
        tone: signal === "GREEN" ? "text-green" : "text-text",
      },
      {
        label: "Brief",
        value: medicalBrief ? "Ready" : "Queued",
        tone: medicalBrief ? "text-cyan" : "text-text",
      },
      {
        label: "Voice",
        value: transcript ? "Streaming" : "Idle",
        tone: transcript ? "text-cyan" : "text-text",
      },
    ]
  }, [activeCase, connected, corridor, medicalBrief, signal, transcript])

  const mapStatusItems = useMemo(() => {
    return [
      {
        label: "Link",
        tone: connected ? "text-green" : "text-red",
        icon: Wifi,
      },
      {
        label: "Voice",
        tone: transcript ? "text-cyan" : "text-red",
        icon: Radio,
      },
      {
        label: "Brief",
        tone: medicalBrief ? "text-green" : "text-red",
        icon: Shield,
      },
    ]
  }, [connected, medicalBrief, transcript])

  useEffect(() => {
    if (!trackedAmbulances.some((item) => item.id === selectedAmbulanceId) && trackedAmbulances[0]) {
      setSelectedAmbulanceId(trackedAmbulances[0].id)
    }
  }, [selectedAmbulanceId, trackedAmbulances])

  return (
    <div className="flex h-full flex-1 flex-col overflow-hidden bg-bg max-lg:h-auto max-lg:overflow-visible">
      <div className="flex flex-1 overflow-hidden max-lg:flex-col max-lg:overflow-visible">
        <div className="relative min-w-0 flex-[1.32] border-r border-border max-lg:h-[420px] max-lg:flex-none max-lg:border-r-0">
          <MapPanel
            gpsData={gps}
            signalState={signal}
            intersectionCoords={intersectionCoords}
            ambulances={trackedAmbulances}
            selectedAmbulanceId={selectedAmbulanceId}
            activeCase={activeCase}
            caseStatus={caseStatus}
            triggerDistance={signalTiming?.trigger_distance_m}
            corridor={corridor}
            metresLeft={metresLeft}
          />

          <div className="absolute left-4 top-1/2 z-[1000] -translate-y-1/2 max-lg:hidden rounded-sm border border-border bg-bg/92 p-2 shadow-lg backdrop-blur">
            <div className="space-y-2">
              {mapStatusItems.map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.label} className="flex items-center gap-2">
                    <div className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-border bg-bg2">
                      <Icon className={`h-3.5 w-3.5 ${item.tone}`} />
                    </div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-text-muted">
                      {item.label}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="absolute left-4 bottom-4 z-[1000] flex gap-2">
            {!medicalBrief && activeCase && (
              <button
                disabled={audioRunning}
                onClick={async () => {
                  if (audioRunning) return
                  setAudioRunning(true)
                  try {
                    await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8080"}/demo/audio`, { method: "POST" })
                  } finally {
                    setTimeout(() => setAudioRunning(false), 12000)
                  }
                }}
                className={`rounded-sm border px-4 py-2 text-xs font-mono uppercase tracking-[0.18em] transition-colors ${
                  audioRunning
                    ? "cursor-not-allowed border-border text-text-muted"
                    : "border-border bg-bg text-text hover:border-border2 hover:bg-bg2"
                }`}
              >
                Run Medical Intake
              </button>
            )}
          </div>
        </div>

        <div className="grid h-full w-[520px] grid-cols-[272px_248px] border-r border-border bg-bg2 max-lg:h-auto max-lg:w-full max-lg:grid-cols-1 max-lg:border-r-0">
          <div className="flex min-h-0 flex-col border-r border-border">
            {/* Trigger Demo — pinned at top */}
            <div className="shrink-0 border-b border-border bg-bg px-4 py-3">
              <button
                onClick={handleStartDemo}
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm border border-red/40 bg-red/10 px-3 py-3 text-xs font-mono uppercase tracking-[0.18em] text-red transition-colors hover:border-red/60 hover:bg-red/15"
              >
                <Radio className="h-4 w-4" />
                {activeCase ? "Restart Demo Call" : "Trigger Demo Call"}
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
              <SignalTimingPanel
                timing={signalTiming}
                corridor={activeCase ? corridor : null}
                traffic={trafficDensity}
                onTrafficChange={onDensityChange}
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-col bg-bg">
            <div className="border-b border-border px-3 py-2.5">
              <div className="mb-2 flex items-center gap-1.5 text-[9px] font-mono uppercase tracking-[0.18em] text-text-muted">
                <Shield className="h-3 w-3 text-green" />
                Operational Metrics
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {adminStatusCards.map((item) => (
                  <div key={item.label} className="rounded-sm border border-border bg-bg2 px-2 py-1.5">
                    <div className="text-[9px] font-mono uppercase tracking-[0.14em] text-text-muted">{item.label}</div>
                    <div className={`mt-0.5 text-xs font-semibold ${item.tone}`}>{item.value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-b border-border p-4">
              {selectedAmbulance && (
                <div className="rounded-sm border border-border bg-bg2 px-3 py-3">
                  <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.18em] text-text-muted">
                    <LocateFixed className="h-3.5 w-3.5 text-cyan" />
                    Tracking Now
                  </div>
                  <div className="mt-2 text-sm font-semibold text-text">
                    {selectedAmbulance.id} · {selectedAmbulance.label}
                  </div>
                  <div className="mt-1 text-xs text-text-dim">
                    {selectedAmbulance.lat.toFixed(4)}, {selectedAmbulance.lng.toFixed(4)}
                  </div>
                  <div className="mt-2 text-xs leading-5 text-text-dim">
                    {selectedAmbulance.status}
                  </div>
                </div>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col bg-bg p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-text-muted">
                    Ambulance Fleet
                  </div>
                  <div className="mt-1 text-xs text-text-dim">1 live, {trackedAmbulances.length - 1} simulated. Select one to follow it.</div>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                <div className="space-y-2">
                  {trackedAmbulances.map((ambulance) => {
                    const selected = ambulance.id === selectedAmbulanceId

                    return (
                      <button
                        key={ambulance.id}
                        onClick={() => setSelectedAmbulanceId(ambulance.id)}
                        className={`w-full rounded-sm border px-3 py-3 text-left transition-colors ${
                          selected
                            ? "border-red/40 bg-red/10"
                            : "border-border bg-bg2 hover:border-border2 hover:bg-bg3"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-sm font-semibold text-text">
                              <Ambulance className={`h-4 w-4 ${ambulance.isLive ? "text-red" : "text-cyan"}`} />
                              <span>{ambulance.id}</span>
                              {ambulance.isLive && (
                                <span className="rounded-full bg-red/15 px-2 py-0.5 text-[10px] font-mono uppercase tracking-[0.16em] text-red">
                                  Live
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-xs text-text-dim">{ambulance.label}</div>
                            <div className="mt-2 text-xs text-text">{ambulance.status}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-mono uppercase tracking-[0.16em] text-text-muted">Speed</div>
                            <div className="mt-1 font-mono text-sm text-text">{Math.round(ambulance.speed)} km/h</div>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="h-28 flex-shrink-0 border-t border-border bg-black px-4 py-2">
        <div
          className="mb-1 flex items-center gap-2 text-[9px] uppercase tracking-[0.18em] text-slate-500"
          style={{ fontFamily: "'Segoe UI', Calibri, Arial, sans-serif" }}
        >
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
          Event Log — Live
        </div>
        <div className="h-[calc(100%-18px)] overflow-auto bg-black px-2 py-0.5">
          <div
            className="space-y-0.5 text-xs text-slate-300"
            style={{
              fontFamily: "Consolas, 'Cascadia Mono', 'Courier New', monospace",
            }}
          >
            {auditLog.length === 0 && <div className="leading-5 text-slate-500">Waiting for the first call</div>}
            {auditLog.map((entry, index) => (
              <div key={`${entry.ts}-${auditLog.length - index}`} className="leading-5">
                <span className="text-slate-500">{entry.ts}</span>{" "}
                <span className="text-cyan-400">{entry.event}</span>{" "}
                <span>{entry.data}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
