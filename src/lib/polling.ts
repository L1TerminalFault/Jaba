"use client";

import { useEffect, useRef } from "react";

export const DEFAULT_POLLING_INTERVAL_MS = 30_000;

export interface UsePollingOptions {
  /** Polling interval in milliseconds. Defaults to 30,000 ms (30 seconds). */
  intervalMs?: number;
  /** Whether polling is currently active. Defaults to true. */
  enabled?: boolean;
  /** Skip polling ticks while the browser tab is hidden. Defaults to true. */
  pauseWhenHidden?: boolean;
}

/**
 * Periodically invokes an async or sync callback without overlapping in-flight runs.
 * Automatically cleans up on unmount and pauses when the tab is hidden by default.
 */
export function usePolling(
  callback: () => void | Promise<unknown>,
  options: UsePollingOptions = {},
): void {
  const {
    intervalMs = DEFAULT_POLLING_INTERVAL_MS,
    enabled = true,
    pauseWhenHidden = true,
  } = options;

  const callbackRef = useRef(callback);
  const inFlightRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const runTick = async () => {
      if (pauseWhenHidden && typeof document !== "undefined" && document.hidden) {
        return;
      }
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await callbackRef.current();
      } catch {
        // Swallow background polling errors; manual refreshes surface errors.
      } finally {
        inFlightRef.current = false;
      }
    };

    const timerId = window.setInterval(runTick, intervalMs);

    const handleVisibilityChange = () => {
      if (pauseWhenHidden && typeof document !== "undefined" && !document.hidden) {
        void runTick();
      }
    };

    if (pauseWhenHidden && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      window.clearInterval(timerId);
      if (pauseWhenHidden && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [enabled, intervalMs, pauseWhenHidden]);
}
