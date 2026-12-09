/**
 * Every `/api` route both hosts serve, in the order they are matched. A host
 * adds its own beside these: the desktop has audio and the CLI sign-ins.
 */
import type { Route } from "./http.js";
import { resourcesRouter } from "./resources.js";
import { publishRouter } from "./publish.js";
import { digestRouter } from "./digest.js";
import { highlightsRouter } from "./highlights.js";
import { settingsRouter } from "./settings.js";
import { providerProfilesRouter, providerRolesRouter } from "./providerProfiles.js";
import { usageRouter } from "./usage.js";
import { threadsRouter } from "./threads.js";
import { notepadRouter } from "./notepad.js";
import { jobsRouter } from "./jobs.js";
import { capabilitiesRouter } from "./capabilities.js";

export const apiRoutes: Route[] = [
  resourcesRouter,
  publishRouter,
  digestRouter,
  highlightsRouter,
  settingsRouter,
  providerProfilesRouter,
  providerRolesRouter,
  usageRouter,
  threadsRouter,
  notepadRouter,
  jobsRouter,
  capabilitiesRouter,
].flatMap((router) => router.routes);
