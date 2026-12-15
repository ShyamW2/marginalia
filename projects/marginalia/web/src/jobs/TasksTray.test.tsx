import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Job } from "@marginalia/shared";
import { JobsProvider } from "./JobsContext.js";
import { TasksTray } from "./TasksTray.js";
import { jobStatusLine } from "./jobLabels.js";

function job(overrides: Partial<Job>): Job {
  return {
    id: "j1",
    kind: "publish",
    resourceId: "r1",
    resourceTitle: "Middlemarch",
    detail: null,
    status: "running",
    progress: { current: 0, total: 0, message: null },
    error: null,
    summary: null,
    startedAt: "2026-12-15T10:00:00.000Z",
    finishedAt: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  cleanup();
});

describe("M60 job status", () => {
  it("a running publish says its stage and count; a finished one says what it produced", () => {
    expect(jobStatusLine(job({ progress: { current: 3, total: 7, message: "Writing notes · 3 of 7" } }))).toBe(
      "Writing notes · 3 of 7",
    );
    expect(jobStatusLine(job({ status: "completed", summary: "2 notes" }))).toBe("2 notes");
    expect(jobStatusLine(job({ status: "completed", kind: "digest" }))).toBe("Done");
  });

  it("the tray shows a failure's reason until the row is dismissed", async () => {
    const failed = job({
      id: "j-failed",
      status: "failed",
      error: "Rate limited by the LLM provider. Try again shortly.",
      finishedAt: "2026-12-15T10:01:00.000Z",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        if (input === "/api/jobs") return { ok: true, json: async () => [failed] } as Response;
        return { ok: false, body: null } as Response;
      }),
    );
    render(
      <JobsProvider>
        <TasksTray />
      </JobsProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Tasks/ }));
    expect(await screen.findByText("Rate limited by the LLM provider. Try again shortly.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss Publish — Middlemarch" }));
    expect(screen.queryByText("Rate limited by the LLM provider. Try again shortly.")).toBeNull();
    expect(screen.getByText("Nothing running or recently finished.")).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem("marginalia:dismissed-jobs") ?? "[]")).toEqual(["j-failed"]);
  });
});
