"use client";

import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "./utils";

/** Run a mutation with a pending flag and consistent success/error toasts. */
export function useRunner() {
  const [pending, setPending] = useState<string | null>(null);
  async function run<T>(key: string, fn: () => Promise<T>, success?: string | ((r: T) => string)) {
    setPending(key);
    try {
      const result = await fn();
      if (success) toast.success(typeof success === "function" ? success(result) : success);
      return result;
    } catch (err) {
      toast.error(errorMessage(err));
      return undefined;
    } finally {
      setPending(null);
    }
  }
  return { run, pending };
}
