import { createRouter, json, empty, eventStream } from "./http.js";
import type { Job } from "@marginalia/shared";
import { cancelJob, getJob, listJobs, subscribeAllJobs, subscribeJob } from "../jobs/registry.js";

export const jobsRouter = createRouter("/api/jobs");

jobsRouter.get("/", () => {
  return json(listJobs());
});

/**
 * SSE stream of every job's creation and progress, registry-wide (M22.5,
 * decisions.md 2026-08-04 "the tray is live for jobs it did not start").
 * Must be registered before `/:id` — Express would otherwise match this
 * path as `:id = "events"`. Same watching-never-owns contract as the
 * per-job stream below: disconnecting here affects nothing.
 */
jobsRouter.get("/events", () =>
  eventStream((sink) => {
    function send(job: Job, event: "created" | "updated"): void {
      sink.write(`event: ${event}\ndata: ${JSON.stringify(job)}\n\n`);
    }

    sink.onEnd(subscribeAllJobs(send));

    // Idle chunked-fetch streams can be dropped silently by an intermediary
    // (or by WebKit's own handling of them) with neither side noticing until
    // a real job event needs to flow — a comment line every 15s gives both
    // ends periodic traffic to detect a dead connection against, matching
    // what native EventSource gets for free from most servers.
    const heartbeat = setInterval(() => sink.write(": heartbeat\n\n"), 15000);
    sink.onEnd(() => clearInterval(heartbeat));
  }),
);

jobsRouter.get("/:id", (_request, { params }) => {
  const job = getJob(params.id);
  if (!job) {
    return json({ error: "job_not_found" }, 404);
  }
  return json(job);
});

/**
 * SSE progress stream for one job (M20.6). Reconnectable and purely a
 * *view* over the registry: disconnecting here never cancels the job (only
 * POST .../cancel does) — the ⚠️ this milestone exists to enforce is that
 * watching and owning stay two different verbs.
 */
jobsRouter.get("/:id/events", (_request, { params }) => {
  const initial = getJob(params.id);
  if (!initial) return empty(404);

  return eventStream((sink) => {
    function send(job: Job): void {
      sink.write(`data: ${JSON.stringify(job)}\n\n`);
      if (job.status !== "running") sink.close();
    }

    // Subscribe before sending the snapshot, not after — otherwise a job that
    // finishes in the gap between the two calls would be missed entirely.
    const unsubscribe = subscribeJob(params.id, send);
    sink.onEnd(() => unsubscribe?.());
    send(initial);

    // Same heartbeat as the all-jobs stream above — this one is shorter-lived
    // (ends when the job does), but a long-running job can still sit idle
    // between progress events for a while.
    const heartbeat = setInterval(() => sink.write(": heartbeat\n\n"), 15000);
    sink.onEnd(() => clearInterval(heartbeat));
  });
});

jobsRouter.post("/:id/cancel", (_request, { params }) => {
  const job = getJob(params.id);
  if (!job) {
    return json({ error: "job_not_found" }, 404);
  }
  cancelJob(params.id);
  return json({ ok: true });
});
