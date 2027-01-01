import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { BACKEND_URL, POLL_INTERVAL } from "../config";
import { useAppContext, type ActiveCase, type CaseSeverity, type MedicalBrief } from "../context/AppContext";
import { sendLocalDispatchNotification } from "../notifications";

const SEVERITY: Record<string, CaseSeverity> = { CRITICAL: "critical", HIGH: "serious", MEDIUM: "stable" };

/** The backend sends what the AI wrote. Anything it left out stays "Unknown", never a made-up value. */
function toBrief(raw: any): MedicalBrief {
  const text = (value: unknown) => (value === null || value === undefined || value === "" ? "Unknown" : String(value));
  return {
    patient: [raw.gender, raw.age].filter((part) => part && !/^unknown$/i.test(String(part))).join(", ") || "Patient",
    chiefComplaint: text(raw.chiefComplaint),
    suspectedDiagnosis: text(raw.suspectedDiagnosis),
    vitals: {
      bp: text(raw.vitals?.bp),
      hr: text(raw.vitals?.hr),
      spo2: text(raw.vitals?.spo2),
      gcs: text(raw.vitals?.gcs),
    },
    resources: Array.isArray(raw.resources) ? raw.resources.map(String) : [],
    medications: text(raw.medications),
    allergies: text(raw.allergies),
  };
}

/**
 * Subscribes the calling screen to the SmartEVP+ dispatch poll loop while
 * mounted. Polls the backend API for state updates.
 */
export function usePolling(): void {
  const router = useRouter();
  const { setActiveCase, setIsConnected, setSignalState, setMedicalBrief } = useAppContext();
  const seenCaseIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    async function poll() {
      if (!active) return;
      try {
        const res = await fetch(`${BACKEND_URL}/api/mobile/state`);
        if (!res.ok) throw new Error("Network response was not ok");
        const data = await res.json();
        
        setIsConnected(!!data.connected);
        setSignalState(data.signal_state || "RED");
        
        setMedicalBrief(data.medical_brief ? toBrief(data.medical_brief) : null);

        if (data.active_case && (data.active_case.id || data.active_case.case_id)) {
          const fetchedCase: ActiveCase = {
            id: data.active_case.id || data.active_case.case_id,
            severity: SEVERITY[data.active_case.severity] ?? "critical",
            location: data.active_case.location || "Unknown Location",
            symptoms: data.active_case.complaint || "Emergency",
            intersection: data.corridor?.next ? `Light ${data.corridor.next} of ${data.corridor.total}` : "No light ahead",
            distanceMeters: data.distance_m ?? null,
            hospital: data.selected_hospital?.name ?? null,
            dispatchedAt: data.active_case.timestamp || Date.now(),
            etaTotalSeconds: 960,
            etaSecondsRemaining: data.eta_seconds ?? null,
          };
          setActiveCase(fetchedCase);

          if (data.driver_status !== "ACCEPTED" && seenCaseIdRef.current !== fetchedCase.id) {
            seenCaseIdRef.current = fetchedCase.id;
            void sendLocalDispatchNotification(fetchedCase.id, fetchedCase.severity.toUpperCase(), fetchedCase.location);
            router.push("/alert");
          }
        } else {
          setActiveCase(null);
          seenCaseIdRef.current = null;
        }
      } catch (e) {
        setIsConnected(false);
      } finally {
        if (active) {
          setTimeout(poll, POLL_INTERVAL);
        }
      }
    }

    poll();

    return () => {
      active = false;
    };
  }, [router, setActiveCase, setIsConnected, setSignalState, setMedicalBrief]);
}

export default usePolling;
