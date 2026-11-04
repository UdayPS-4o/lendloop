import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Outbox safety net: recover deliveries whose action died mid-flight.
crons.interval("outbox sweep", { minutes: 1 }, internal.outbox.sweep, {});

// Dead-man's switch + integration health checks.
crons.interval("integration health", { minutes: 15 }, internal.monitoring.check, {});

// Retention for operational data (audit log is never pruned).
crons.daily("retention", { hourUTC: 3, minuteUTC: 17 }, internal.monitoring.prune, {});

export default crons;
