/**
 * Helpers that code sent into the page may need. `tsx` (esbuild with
 * keepNames) wraps named functions in a `__name(fn, "name")` call, and that
 * helper only exists in Node. Without this, any function passed to
 * `page.evaluate` that declares an inner named function throws
 * "__name is not defined" inside the page.
 */
export const PAGE_HELPERS = "globalThis.__name ??= (fn) => fn;";
