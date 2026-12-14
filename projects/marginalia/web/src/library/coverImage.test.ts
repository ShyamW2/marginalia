import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCover } from "./coverImage.js";

afterEach(() => vi.unstubAllGlobals());

describe("fetchCover", () => {
  it("loads through fetch (the iOS host answers fetch, not <img>) and shares the bytes", async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(["jpeg"]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await fetchCover("book-a");
    const second = await fetchCover("book-a");
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/resources/book-a/cover");
  });

  it("is null for a book with no cover, and doesn't remember the miss", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchCover("book-b")).toBeNull();
    expect(await fetchCover("book-b")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never rejects on a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await expect(fetchCover("book-c")).resolves.toBeNull();
  });
});
