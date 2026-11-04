"use client";

import { useEffect, useState } from "react";

/** A clock that ticks, so countdowns and "x ago" stay honest without impure renders. */
export function useNow(intervalMs = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
