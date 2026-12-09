import { describe, expect, it, vi } from "vitest";
import type { Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { BUSY_AFTER_MS, openPool } from "./pool.js";

function sqliteFailing(times: number, error: Error) {
  let calls = 0;
  const install = vi.fn(async () => {
    calls++;
    if (calls <= times) throw error;
    return { ok: true };
  });
  return { sqlite3: { installOpfsSAHPoolVfs: install } as unknown as Sqlite3Static, install };
}

const lockError = Object.assign(new Error("access handle is held"), { name: "InvalidStateError" });

describe("opening the SAH pool (decisions.md 2026-12-08 latest)", () => {
  it("retries a held lock until it is released, and says it is busy only after the bounded wait", async () => {
    const { sqlite3, install } = sqliteFailing(12, lockError);
    let clock = 0;
    const busy: number[] = [];
    const result = await openPool(
      sqlite3,
      (attempt) => busy.push(attempt),
      async (ms) => void (clock += ms),
      () => clock,
    );
    expect("value" in result).toBe(true);
    expect(install).toHaveBeenCalledTimes(13);
    expect(busy.length).toBeGreaterThan(0);
    // Backoff doubles from 100 ms: 100+200+400+800+1600 = 3100 before the first report.
    expect(busy[0]).toBe(6);
    expect(clock).toBeGreaterThan(BUSY_AFTER_MS);
  });

  it("does not report busy when the lock clears inside the bounded wait", async () => {
    const { sqlite3 } = sqliteFailing(2, lockError);
    let clock = 0;
    const onBusy = vi.fn();
    await openPool(sqlite3, onBusy, async (ms) => void (clock += ms), () => clock);
    expect(onBusy).not.toHaveBeenCalled();
  });

  it("fails at once on an error that is not a lock, rather than spinning", async () => {
    const { sqlite3, install } = sqliteFailing(99, Object.assign(new Error("no OPFS"), { name: "NotSupportedError" }));
    const result = await openPool(sqlite3, () => {}, async () => {}, () => 0);
    expect(result).toEqual({ error: expect.stringContaining("NotSupportedError") });
    expect(install).toHaveBeenCalledTimes(1);
  });
});
