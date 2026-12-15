import { PublishOptionsSchema, DEFAULT_PUBLISH_OPTIONS, type PublishOptions } from "@marginalia/shared";
import type { Db } from "../platform/db.js";

/**
 * M60: what this book publishes, remembered per book on `resource_ai_settings`
 * (the lookahead and thematic-quote toggles' row). An unset or unreadable
 * value reads as the defaults rather than failing a publish over a setting.
 */
export function getPublishOptions(db: Db, resourceId: string): PublishOptions {
  const row = db
    .prepare("SELECT publish_options FROM resource_ai_settings WHERE resource_id = ?")
    .get(resourceId) as { publish_options: string } | undefined;
  if (!row?.publish_options) return { ...DEFAULT_PUBLISH_OPTIONS, quoteKinds: [...DEFAULT_PUBLISH_OPTIONS.quoteKinds] };
  try {
    const parsed = PublishOptionsSchema.safeParse(JSON.parse(row.publish_options));
    if (parsed.success) return parsed.data;
  } catch {
    // fall through to the defaults
  }
  return { ...DEFAULT_PUBLISH_OPTIONS, quoteKinds: [...DEFAULT_PUBLISH_OPTIONS.quoteKinds] };
}

export function setPublishOptions(db: Db, resourceId: string, options: PublishOptions): PublishOptions {
  const normalized = PublishOptionsSchema.parse(options);
  db.prepare(
    `INSERT INTO resource_ai_settings (resource_id, publish_options, updated_at)
     VALUES (@resourceId, @publishOptions, @updatedAt)
     ON CONFLICT(resource_id) DO UPDATE SET
       publish_options = @publishOptions, updated_at = @updatedAt`,
  ).run({ resourceId, publishOptions: JSON.stringify(normalized), updatedAt: new Date().toISOString() });
  return normalized;
}
