"use client"

import { useState } from "react"

import type { Corridor, SignalTiming } from "@/hooks/use-socket"

interface SignalTimingPanelProps {
  timing: SignalTiming | null
  corridor: Corridor | null
  traffic: number
  onTrafficChange: (level: number) => void
}

function duration(seconds: number) {
  const total = Math.round(seconds)
  return total < 60 ? `${total} s` : `${Math.floor(total / 60)} min ${total % 60} s`
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-text-dim">{label}</span>
        <span className="tabular-nums text-text">{value < 10 ? value.toFixed(1) : Math.round(value)} s</span>
      </div>
      <div className="mt-1 h-1.5 bg-border">
        <div className={`h-full ${color} transition-[width] duration-500`} style={{ width: `${Math.max(1, (Math.max(value, 0) / max) * 100)}%` }} />
      </div>
    </div>
  )
}

/** How early a light opens, and what that choice costs in the simulation. */
export function SignalTimingPanel({ timing, corridor, traffic, onTrafficChange }: SignalTimingPanelProps) {
  const [level, setLevel] = useState<number | null>(null)
  const shown = level ?? traffic
  const lights = corridor?.total ?? 0

  return (
    <div className="px-4 py-4">
      <h2 className="text-sm font-semibold text-text">When to open a light</h2>

      <label htmlFor="traffic" className="mt-4 flex justify-between text-xs text-text-dim">
        Traffic
        <span className="tabular-nums text-text">{Math.round(shown * 100)}%</span>
      </label>
      <input
        id="traffic"
        type="range"
        min="0"
        max="1"
        step="0.1"
        value={shown}
        onChange={(event) => {
          const next = Number(event.target.value)
          setLevel(next)
          onTrafficChange(next)
        }}
        className="mt-2 w-full cursor-pointer accent-cyan"
      />
      <div className="flex justify-between text-xs text-text-dim">
        <span>Empty</span>
        <span>Full</span>
      </div>

      {!timing ? (
        <p className="mt-5 text-xs text-text-dim">Waiting for the timing service.</p>
      ) : (
        <>
          <p className="mt-5 text-3xl font-semibold tabular-nums text-text">{timing.trigger_distance_m} m</p>
          <p className="text-xs text-text-dim">before the ambulance arrives</p>

          <h3 className="mt-5 text-xs font-semibold text-text">Ambulance waits, per light</h3>
          <div className="mt-2 space-y-2.5">
            <Bar label="No help" value={timing.simulated.none.wait_s} max={40} color="bg-red" />
            <Bar label={`Always at ${timing.fixed_trigger_m} m`} value={timing.simulated.fixed.wait_s} max={40} color="bg-text-dim" />
            <Bar label="This distance" value={timing.simulated.best.wait_s} max={40} color="bg-green" />
          </div>

          <h3 className="mt-5 text-xs font-semibold text-text">Extra waiting for all other cars</h3>
          <dl className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between">
              <dt className="text-text-dim">Always at {timing.fixed_trigger_m} m</dt>
              <dd className="tabular-nums text-text">{duration(Math.max(timing.simulated.fixed.others_s, 0))}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-text-dim">This distance</dt>
              <dd className="tabular-nums text-text">{duration(Math.max(timing.simulated.best.others_s, 0))}</dd>
            </div>
          </dl>

          {lights > 1 && (
            <p className="mt-5 border-t border-border pt-4 text-xs leading-5 text-text-dim">
              <span className="text-text">{lights} lights on this route.</span> Without help, about{" "}
              <span className="text-red">{duration(lights * timing.simulated.none.wait_s)}</span> of waiting. With it,{" "}
              <span className="text-green">{duration(lights * timing.simulated.best.wait_s)}</span>.
            </p>
          )}
          <p className="mt-4 text-xs leading-5 text-text-dim">Simulated, average of {timing.runs_per_case} runs. Not measured on a road.</p>
        </>
      )}
    </div>
  )
}
