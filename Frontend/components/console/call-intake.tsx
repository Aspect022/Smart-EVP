"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Mic, PhoneIncoming, Square, X } from "lucide-react"

import { getBackendUrl } from "@/lib/socket"

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM"] as const

export type CallDetails = {
  severity: (typeof SEVERITIES)[number]
  complaint: string
  location: string
  patient: string
}

const SAMPLES = [
  {
    name: "Chest pain",
    text: "Hello, please come fast! My father, he is fifty eight, he is holding his chest and sweating a lot. He says the pain is going into his left arm. We are in Vasanth Nagar, near the Cantonment station.",
  },
  {
    name: "Hindi and English",
    text: "Jaldi aaiye please, meri mummy gir gayi hai, she is not responding. Umar sattar saal. Hum Vasanth Nagar mein hain, Mount Carmel College ke paas.",
  },
]

const field =
  "mt-1 w-full rounded-sm border border-border bg-bg px-3 py-2 text-sm text-text focus:border-cyan focus:outline-none"
const label = "block text-xs text-text-dim"

/** The operator reads or dictates a call, the AI fills in the case, and the operator checks it before sending help. */
export function CallIntake({ onDispatch }: { onDispatch: (details: CallDetails) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const recognition = useRef<any>(null)
  const request = useRef(0)
  const [text, setText] = useState("")
  const [listening, setListening] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState("")
  const [details, setDetails] = useState<(CallDetails & { ask: string; byAi: boolean }) | null>(null)

  const stopListening = () => {
    recognition.current?.stop()
    recognition.current = null
    setListening(false)
  }
  useEffect(() => () => recognition.current?.stop(), [])

  const close = () => dialog.current?.close()

  const reset = () => {
    request.current++
    stopListening()
    setReading(false)
    setDetails(null)
    setError("")
    setText("")
  }

  const listen = () => {
    if (listening) return stopListening()
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
    if (!Recognition) return setError("This browser can't listen. Type what the caller says instead.")
    setError("")
    setDetails(null)
    const before = text ? `${text.trim()} ` : ""
    const listener = new Recognition()
    listener.lang = "en-IN"
    listener.continuous = true
    listener.interimResults = true
    listener.onresult = (event: any) =>
      setText(before + Array.from(event.results as any[], (result) => result[0].transcript).join(""))
    listener.onerror = (event: any) => {
      if (event.error !== "no-speech") setError("The microphone isn't available. Type what the caller says instead.")
    }
    listener.onend = () => setListening(false)
    listener.start()
    recognition.current = listener
    setListening(true)
  }

  const read = async () => {
    stopListening()
    setError("")
    setDetails(null)
    setReading(true)
    const id = ++request.current
    try {
      const response = await fetch(`${getBackendUrl()}/api/call/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      if (!response.ok) throw new Error(String(response.status))
      const answer = await response.json()
      if (id !== request.current) return
      setDetails({
        severity: answer.severity,
        complaint: answer.complaint ?? "",
        location: answer.location ?? "",
        patient: answer.patient ?? "",
        ask: answer.ask ?? "",
        byAi: answer.read_by === "AI",
      })
    } catch {
      if (id === request.current) setError("The call couldn't be read. Check that the backend is running, then try again.")
    } finally {
      if (id === request.current) setReading(false)
    }
  }

  const change = (values: Partial<CallDetails>) => setDetails((current) => current && { ...current, ...values })

  return (
    <>
      <button
        onClick={() => dialog.current?.showModal()}
        className="inline-flex items-center gap-2 rounded-sm border border-cyan/40 bg-cyan/10 px-3 py-2 font-mono text-xs uppercase tracking-[0.18em] text-cyan transition-colors hover:border-cyan/60 hover:bg-cyan/15"
      >
        <PhoneIncoming className="h-4 w-4" />
        Take a call
      </button>

      <dialog
        ref={dialog}
        onClose={reset}
        aria-labelledby="call-title"
        className="m-auto w-[min(46rem,calc(100vw-2rem))] rounded-md border border-border bg-bg2 p-0 text-text backdrop:bg-black/70"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 id="call-title" className="text-lg font-semibold">Emergency call</h2>
          <button onClick={close} aria-label="Close" className="rounded-sm p-1 text-text-dim hover:text-text">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label htmlFor="call-text" className={label}>What the caller says</label>
            <textarea
              id="call-text"
              rows={4}
              maxLength={2000}
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setDetails(null)
              }}
              className={`${field} resize-none text-base leading-7`}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <button
                onClick={listen}
                aria-pressed={listening}
                className="inline-flex items-center gap-2 rounded-sm border border-border px-3 py-1.5 hover:border-cyan aria-pressed:border-red aria-pressed:text-red"
              >
                {listening ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                {listening ? "Stop listening" : "Listen"}
              </button>
              <span className="ml-1 text-text-dim">Samples:</span>
              {SAMPLES.map((sample) => (
                <button
                  key={sample.name}
                  onClick={() => {
                    stopListening()
                    setDetails(null)
                    setText(sample.text)
                  }}
                  className="rounded-sm border border-border px-3 py-1.5 hover:border-cyan"
                >
                  {sample.name}
                </button>
              ))}
              {!details && (
                <button
                  onClick={read}
                  disabled={reading || !text.trim()}
                  className="ml-auto inline-flex items-center gap-2 rounded-sm bg-cyan px-4 py-1.5 font-semibold text-bg disabled:opacity-50"
                >
                  {reading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {reading ? "Reading the call" : "Fill in the case"}
                </button>
              )}
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-red">{error}</p>}

          {details && (
            <div className="border-t border-border pt-4">
              <p className="text-sm text-text-dim" role="status">
                {details.byAi ? "Filled in by AI. Check it before you send help." : "No AI was available, so only a few words were checked. Read the call yourself."}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Severity
                  <select value={details.severity} onChange={(event) => change({ severity: event.target.value as CallDetails["severity"] })} className={`${field} ${details.severity === "CRITICAL" ? "text-red" : ""}`}>
                    {SEVERITIES.map((severity) => <option key={severity}>{severity}</option>)}
                  </select>
                </label>
                <label className={label}>
                  Patient
                  <input value={details.patient} placeholder="Not said" onChange={(event) => change({ patient: event.target.value })} className={field} />
                </label>
                <label className={`${label} sm:col-span-2`}>
                  Problem
                  <input value={details.complaint} onChange={(event) => change({ complaint: event.target.value })} className={field} />
                </label>
                <label className={`${label} sm:col-span-2`}>
                  Place
                  <input value={details.location} placeholder="Not said. Ask the caller" onChange={(event) => change({ location: event.target.value })} className={field} />
                </label>
              </div>
              {details.ask && <p className="mt-3 text-sm">Ask the caller: <strong className="font-semibold text-amber">{details.ask}</strong></p>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-text-dim">Simulation: the map and drive always use Vasanth Nagar.</p>
                <button
                  onClick={() => {
                    const { severity, complaint, location, patient } = details
                    onDispatch({ severity, complaint, location, patient })
                    close()
                  }}
                  disabled={!details.complaint.trim() || !details.location.trim()}
                  className="rounded-sm bg-red px-5 py-2 font-semibold text-white disabled:opacity-50"
                >
                  Send an ambulance
                </button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </>
  )
}
