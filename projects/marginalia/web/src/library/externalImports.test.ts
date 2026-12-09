import { describe, expect, it, vi } from "vitest";
import { offerFiles, receiveExternalImports } from "./externalImports.js";

describe("externalImports", () => {
  it("holds files offered before a library mounts, then hands them over once", () => {
    const a = new File(["a"], "a.epub");
    offerFiles([a]);
    const importer = vi.fn();
    const stop = receiveExternalImports(importer);
    expect(importer).toHaveBeenCalledWith([a]);
    const b = new File(["b"], "b.pdf");
    offerFiles([b]);
    expect(importer).toHaveBeenLastCalledWith([b]);
    stop();
    offerFiles([new File(["c"], "c.epub")]);
    expect(importer).toHaveBeenCalledTimes(2);
  });
});
