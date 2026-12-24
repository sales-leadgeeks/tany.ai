"use client";

import { useEffect, useRef, useState } from "react";

import type { ActionResult } from "@/lib/action-result";
import type { Job } from "@/lib/admin-api";

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 60_000;

export type JobOutcome =
  | { kind: "succeeded"; result: NonNullable<Job["result"]> }
  | { kind: "failed"; error?: string }
  /** The API no longer knows the job. */
  | { kind: "gone" }
  /** Still running when polling gave up. */
  | { kind: "timeout" }
  /** The status itself could not be read. */
  | { kind: "unknown"; error?: string };

/** Follows a background job until it ends, and reports the outcome once. */
export function useJobPolling(
  getJobStatus: (id: string) => Promise<ActionResult<Job | null>>,
  onFinish: (outcome: JobOutcome) => void,
) {
  const [jobId, setJobId] = useState<string | null>(null);

  // Latest callbacks for the polling effect, so a new identity never restarts the poll.
  const callbacks = useRef({ getJobStatus, onFinish });
  useEffect(() => {
    callbacks.current = { getJobStatus, onFinish };
  });

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (outcome: JobOutcome) => {
      if (cancelled) return;
      stop();
      setJobId(null);
      callbacks.current.onFinish(outcome);
    };
    const poll = async () => {
      try {
        const result = await callbacks.current.getJobStatus(jobId);
        if (cancelled) return;
        if (!result.success) return finish({ kind: "unknown", error: result.error });
        const job = result.data;
        if (job === null) return finish({ kind: "gone" });
        if (job.status === "succeeded") return finish({ kind: "succeeded", result: job.result ?? {} });
        if (job.status === "failed") return finish({ kind: "failed", error: job.error });
        pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
      } catch {
        finish({ kind: "unknown" });
      }
    };
    const capTimer = setTimeout(() => finish({ kind: "timeout" }), POLL_TIMEOUT_MS);
    const stop = () => {
      cancelled = true;
      clearTimeout(pollTimer);
      clearTimeout(capTimer);
    };

    pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
    return stop;
  }, [jobId]);

  return { polling: jobId !== null, follow: setJobId };
}
