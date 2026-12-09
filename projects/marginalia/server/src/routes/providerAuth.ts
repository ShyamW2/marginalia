import { createRouter, json, empty } from "@marginalia/core/api/http.js";
import { ProviderAuthProviderSchema } from "@marginalia/shared";
import {
  cancelAuthFlow,
  checkAuthStatus,
  describeCli,
  getAuthFlow,
  logout,
  startAuthFlow,
} from "../llm/authFlows.js";

export const providerAuthRouter = createRouter("/api/provider-auth");

function parseProvider(params: Record<string, string>) {
  const parsed = ProviderAuthProviderSchema.safeParse(params.provider);
  return parsed.success ? parsed.data : null;
}

const invalidProvider = () => json({ error: "invalid_provider" }, 400);

providerAuthRouter.get("/:provider/status", async (_request, { params }) => {
  const provider = parseProvider(params);
  if (!provider) return invalidProvider();
  return json(await checkAuthStatus(provider));
});

/** Read-only machine diagnostics behind the Settings setup guide — where the
 * CLI is, or where we looked for it. Never returns credentials. */
providerAuthRouter.get("/:provider/diagnostics", async (_request, { params }) => {
  const provider = parseProvider(params);
  if (!provider) return invalidProvider();
  return json(await describeCli(provider));
});

providerAuthRouter.post("/:provider/login", (_request, { params }) => {
  const provider = parseProvider(params);
  if (!provider) return invalidProvider();
  return json(startAuthFlow(provider), 201);
});

providerAuthRouter.get("/:provider/login/:flowId", (_request, { params }) => {
  if (!parseProvider(params)) return invalidProvider();
  const flow = getAuthFlow(params.flowId);
  if (!flow) {
    return json({ error: "flow_not_found" }, 404);
  }
  return json(flow);
});

providerAuthRouter.delete("/:provider/login/:flowId", (_request, { params }) => {
  if (!parseProvider(params)) return invalidProvider();
  cancelAuthFlow(params.flowId);
  return empty(204);
});

providerAuthRouter.post("/:provider/logout", async (_request, { params }) => {
  const provider = parseProvider(params);
  if (!provider) return invalidProvider();
  await logout(provider);
  return empty(204);
});
