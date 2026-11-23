"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Asks the server to look again every few seconds, for a short while, then stops (the page says what to do next). */
export function AutoRefresh({ everyMs = 4000, times = 8 }: { everyMs?: number; times?: number }) {
  const router = useRouter();

  useEffect(() => {
    let remaining = times;
    const timer = setInterval(() => {
      remaining -= 1;
      router.refresh();
      if (remaining <= 0) clearInterval(timer);
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, times]);

  return null;
}
