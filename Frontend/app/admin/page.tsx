"use client"

import { Suspense } from "react"
import { Radio } from "lucide-react"

import { CallIntake, type CallDetails } from "@/components/console/call-intake"
import { ConsoleHeader } from "@/components/console/console-header"
import { AdminView } from "@/components/dashboard/views/admin-view"
import { useSocket } from "@/hooks/use-socket"
import { getBackendUrl } from "@/lib/socket"

const INTERSECTION_COORDS = { lat: 12.9716, lng: 77.5946 }

function AdminConsoleContent() {
  const {
    connected,
    gps,
    signal,
    latency,
    case: activeCase,
    caseStatus,
    brief: medicalBrief,
    transcript,
    auditLog,
    preemptionCount,
    signalTiming,
    corridor,
    metresLeft,
    trafficDensity,
    setTrafficDensity,
    selectedHospital,
  } = useSocket()

  const startCase = async (details?: CallDetails) => {
    try {
      await fetch(`${getBackendUrl()}/demo/trigger`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details ?? {}),
      })
    } catch (error) {
      console.error("Failed to trigger demo", error)
    }
  }
  const handleStartDemo = () => startCase()

  return (
    <div className="min-h-screen bg-bg text-text">
      <ConsoleHeader
        title="Admin Portal"
        consoleLabel="Admin Station"
        connected={connected}
        statusContent={
          <div className="flex flex-wrap items-center gap-2">
            <CallIntake onDispatch={startCase} />
            <button
              onClick={handleStartDemo}
              className="inline-flex items-center gap-2 rounded-sm border border-red/40 bg-red/10 px-3 py-2 text-xs font-mono uppercase tracking-[0.18em] text-red transition-colors hover:border-red/60 hover:bg-red/15"
            >
              <Radio className="h-4 w-4" />
              {activeCase ? "Restart Demo Call" : "Trigger Demo Call"}
            </button>
          </div>
        }
      />
      <main className="h-[calc(100vh-97px)] max-lg:h-auto">
        <AdminView
          gps={gps}
          signal={signal}
          latency={latency}
          activeCase={activeCase}
          caseStatus={caseStatus}
          medicalBrief={medicalBrief}
          transcript={transcript}
          auditLog={auditLog}
          connected={connected}
          preemptionCount={preemptionCount}
          intersectionCoords={INTERSECTION_COORDS}
          handleStartDemo={handleStartDemo}
          signalTiming={signalTiming}
          corridor={corridor}
          metresLeft={metresLeft}
          trafficDensity={trafficDensity}
          onDensityChange={setTrafficDensity}
          selectedHospital={selectedHospital}
        />
      </main>
    </div>
  )
}

export default function AdminConsolePage() {
  return (
    <Suspense fallback={<div className="h-screen bg-bg" />}>
      <AdminConsoleContent />
    </Suspense>
  )
}
