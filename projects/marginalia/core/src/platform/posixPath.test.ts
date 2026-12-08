import path from "node:path";
import { describe, expect, it } from "vitest";
import { basename, dirname, extname, join, normalize } from "./posixPath.js";

const CASES = [
  "", ".", "..", "/", "a", "a/", "a/b", "/a/b/", "a//b", "./a", "a/./b", "a/../b", "../a", "a/../../b",
  "/..", "/a/../..", "OEBPS/content.opf", "OEBPS/../mimetype", "a b/c d.xhtml", ".hidden", "x/.hidden",
  "file.tar.gz", "trailing.", "..a", "a..", "Concepts/Name.md", "./", "a/..", "../../",
];

describe("posixPath agrees with node:path.posix", () => {
  it.each(CASES)("%j", (input) => {
    expect(normalize(input)).toBe(path.posix.normalize(input));
    expect(dirname(input)).toBe(path.posix.dirname(input));
    expect(extname(input)).toBe(path.posix.extname(input));
    expect(basename(input)).toBe(path.posix.basename(input));
    expect(basename(input, extname(input))).toBe(path.posix.basename(input, path.posix.extname(input)));
    for (const other of CASES) expect(join(input, other)).toBe(path.posix.join(input, other));
  });
});
