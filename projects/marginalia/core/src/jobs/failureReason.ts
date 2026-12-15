import { LLMError, type LLMErrorCode } from "../llm/provider.js";

const LLM_REASON: Record<LLMErrorCode, string> = {
  auth: "The LLM provider rejected its credentials. Check the profile in Settings.",
  rate_limit: "Rate limited by the LLM provider. Try again shortly.",
  context_too_large: "Too large for the configured model's context window.",
  extract_parse_failed: "The model's answer couldn't be parsed. Try again.",
  network: "Couldn't reach the LLM provider.",
  refused: "The model declined to answer.",
  unknown: "The LLM provider returned an error.",
};

/**
 * M60 "every job that fails shows its reason": the sentence the tray shows
 * for a failed job. A provider error is named by its code, with the
 * provider's own message after it when that says more than the code does;
 * anything else is its message, which is the job's own wording.
 */
export function jobFailureReason(err: unknown): string {
  if (err instanceof LLMError) {
    const base = LLM_REASON[err.code];
    const detail = err.message && err.message !== err.code ? err.message.trim() : "";
    return detail ? `${base} (${detail})` : base;
  }
  if (err instanceof Error) return err.message || err.name;
  return String(err);
}
