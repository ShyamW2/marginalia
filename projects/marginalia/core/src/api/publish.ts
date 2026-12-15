import { PublishOptionsSchema, type PublishResult } from "@marginalia/shared";
import { createRouter, json, readJson } from "./http.js";
import { getResourceById } from "../library/store.js";
import { getProvider, LLMError } from "../llm/provider.js";
import { getRawSettings } from "../settings/store.js";
import { publishResource } from "../vault/compiler.js";
import { getPublishOptions, setPublishOptions } from "../vault/publishOptions.js";
import { startJob } from "../jobs/registry.js";

export const publishRouter = createRouter("/api/resources");

/** The line the tray (and the job's toast) shows when a publish finishes. */
export function formatPublishSummary(result: PublishResult): string {
  const skipped =
    result.skipped && result.skipped > 0
      ? `${result.skipped} ${result.skipped === 1 ? "note was" : "notes were"} edited in the vault and left alone`
      : "";
  if (result.notes === 0) {
    return skipped ? `Nothing new to publish; ${skipped}.` : "Already up to date. Nothing new to publish.";
  }
  const noteWord = result.notes === 1 ? "note" : "notes";
  const parts = [`${result.notes} ${noteWord}`];
  if (result.conceptsCreated > 0 || result.conceptsLinked > 0) {
    const conceptWord = result.conceptsCreated === 1 ? "concept" : "concepts";
    parts.push(`${result.conceptsCreated} new ${conceptWord}`, `${result.conceptsLinked} linked`);
  }
  if (skipped) parts.push(skipped);
  return parts.join(", ");
}

publishRouter.get("/:id/publish-options", (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) return json({ error: "resource_not_found" }, 404);
  return json(getPublishOptions(db, resource.id));
});

publishRouter.put("/:id/publish-options", async (request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) return json({ error: "resource_not_found" }, 404);
  const parsed = PublishOptionsSchema.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  return json(setPublishOptions(db, resource.id, parsed.data));
});

/**
 * M60: publish is a job, so the tasks tray shows its stage and count, and a
 * failure's reason stays there until the row is dismissed. The checks a
 * reader can fix before anything runs (no vault, no provider when one is
 * needed) still answer synchronously, so the click that caused them gets the
 * message.
 */
publishRouter.post("/:id/publish", async (_request, { db, params }) => {
  const resource = getResourceById(db, params.id);
  if (!resource) {
    return json({ error: "resource_not_found" }, 404);
  }

  const { vaultPath } = getRawSettings(db);
  if (!vaultPath) {
    return json({ error: "vault_path_unset" }, 400);
  }

  const options = getPublishOptions(db, resource.id);
  const provider = getProvider(db, "digest", "extract", resource.id);
  // Only annotations need a model; a book publishing quotes or its digest
  // alone publishes with no provider at all.
  if (!provider && options.annotations && !options.quotes && !options.digest && !options.thematic) {
    return json({ error: "provider_unconfigured" }, 400);
  }

  const job = startJob(
    "publish",
    resource.id,
    resource.title,
    async (signal, reportProgress) => {
      try {
        const result = await publishResource(db, provider, resource.id, vaultPath, {
          options,
          signal,
          onProgress: reportProgress,
        });
        return formatPublishSummary(result);
      } catch (err) {
        // The reason travels with the job (M54, M60): on the iPad this log is
        // in a Worker's console nobody is watching.
        // eslint-disable-next-line no-console
        console.error(err instanceof LLMError ? `[publish] ${err.code}: ${err.message}` : "[publish]", err);
        throw err;
      }
    },
  );
  return json({ jobId: job.id }, 202);
});
