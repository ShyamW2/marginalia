import { DEFAULT_PUBLISH_OPTIONS, PublishOptionsSchema, StartJobResponseSchema, type PublishOptions } from "@marginalia/shared";

export type PublishStart = { ok: true; jobId: string } | { ok: false; message: string };

/** The reasons a publish can't start, said as what to do about them. Once it
 * has started, a failure is the job's own `error` (core's `jobFailureReason`). */
function errorMessage(code: string | undefined, detail?: string): string {
  switch (code) {
    case "vault_path_unset":
      return "Set a vault path in Settings first.";
    case "provider_unconfigured":
      return "Configure an LLM provider in Settings first, or choose something to publish that doesn't need one.";
    case "resource_not_found":
      return "That book isn't in the library anymore.";
    default:
      return detail ? `Publish failed: ${detail}` : "Publish failed.";
  }
}

/** M60: POSTs /api/resources/:id/publish, which starts a job and answers
 * with its id; the tasks tray and the job's toast take it from there. */
export async function startPublish(resourceId: string): Promise<PublishStart> {
  try {
    const res = await fetch(`/api/resources/${resourceId}/publish`, { method: "POST" });
    const body: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      const { error, detail } = body as { error?: string; detail?: string };
      return { ok: false, message: errorMessage(error, detail) };
    }
    const parsed = StartJobResponseSchema.safeParse(body);
    return parsed.success ? { ok: true, jobId: parsed.data.jobId } : { ok: false, message: "Publish failed." };
  } catch {
    return { ok: false, message: "Couldn't reach the server." };
  }
}

export async function fetchPublishOptions(resourceId: string): Promise<PublishOptions> {
  try {
    const res = await fetch(`/api/resources/${resourceId}/publish-options`);
    if (res.ok) {
      const parsed = PublishOptionsSchema.safeParse(await res.json());
      if (parsed.success) return parsed.data;
    }
  } catch {
    // fall through
  }
  return { ...DEFAULT_PUBLISH_OPTIONS, quoteKinds: [...DEFAULT_PUBLISH_OPTIONS.quoteKinds] };
}

export async function savePublishOptions(resourceId: string, options: PublishOptions): Promise<boolean> {
  try {
    const res = await fetch(`/api/resources/${resourceId}/publish-options`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Whether the choice publishes anything at all. */
export function publishesSomething(options: PublishOptions): boolean {
  return options.annotations || options.digest || options.thematic || (options.quotes && options.quoteKinds.length > 0);
}
