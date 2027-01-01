"use client"

import type { Corridor } from "@/hooks/use-socket"

interface CorridorBarProps {
  corridor: Corridor | null
  distance: number | null
}

/** The driver's view of the lights ahead: one mark per light, and the distance to the next one. */
export function CorridorBar({ corridor, distance }: CorridorBarProps) {
  const open = corridor?.junctions.some((light) => light.state === "OPEN") ?? false
  const next = corridor?.next ?? null

  let message = "No route yet"
  if (corridor?.off_route) message = "Off the route. Lights are back to normal"
  else if (corridor && next === null) message = "All lights passed"
  else if (corridor && open) message = `Light ${next} of ${corridor.total} is green`
  else if (corridor) message = `Light ${next} of ${corridor.total} is next`

  return (
    <div className={`flex min-h-14 flex-wrap items-center gap-x-6 gap-y-2 border-y px-5 py-2 transition-colors duration-500 ${open ? "border-green/50 bg-green/15" : "border-border bg-bg2"}`}>
      <p role="status" className={`min-w-52 text-base font-semibold ${open ? "text-green" : "text-text"}`}>{message}</p>
      <ol aria-hidden className="flex flex-1 items-center gap-1.5">
        {corridor?.junctions.map((light, i) => (
          <li
            key={i}
            className={`h-2.5 flex-1 rounded-full transition-colors duration-300 ${
              light.state === "OPEN" ? "bg-green" : light.state === "PASSED" ? "bg-text-muted" : "bg-red/40"
            }`}
          />
        ))}
      </ol>
      {distance != null && next !== null && (
        <p className="min-w-20 text-right text-lg font-semibold tabular-nums text-text">
          {distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${distance} m`}
        </p>
      )}
    </div>
  )
}
