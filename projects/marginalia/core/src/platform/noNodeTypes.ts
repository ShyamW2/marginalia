// A compile-time tripwire for tsconfig.json's seam (IPAD.md §3.1). `types: []`
// stops @types/node being included, but a dependency's own type reference can
// still drag it in, silently. If that happens these two lines stop being
// errors, and the unused directives fail the build.

// @ts-expect-error `Buffer` must not exist in core
export type NoNodeBuffer = typeof Buffer;
// @ts-expect-error `process` must not exist in core
export type NoNodeProcess = typeof process;
