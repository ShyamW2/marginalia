import type { Job } from "@marginalia/shared";

/** One name per job kind, for the tray and the toast alike. */
export const JOB_KIND_LABEL: Record<Job["kind"], string> = {
  digest: "Digest",
  thematic: "Thematic reading",
  "theme-tagging": "Theme tagging",
  "theme-distillation": "Theme distillation",
  "audio-render": "Rendering audio",
  "cast-scan": "Casting",
  "pdf-import": "Importing PDF",
  publish: "Publish",
};

/**
 * M60: what a job's row says about where it is. A running job says its stage
 * ("Writing notes · 3 of 7"); a finished one says what it produced, if the
 * job said; a failed one says why, which is the reason the route returned and
 * is kept until the row is dismissed.
 */
export function jobStatusLine(job: Job): string {
  switch (job.status) {
    case "running":
      return job.progress.message ?? (job.progress.total > 0 ? `${job.progress.current} of ${job.progress.total}` : "Working…");
    case "completed":
      return job.summary ?? "Done";
    case "cancelled":
      return "Cancelled";
    case "failed":
      return "Failed";
  }
}
