/** RULES §3 regex engine (Thompson NFA, linear time) — implementation lives in the pure lib. */
import { compileRegex, type CompiledRegex, validateRegex } from '../../lib/regex.js';

export { compileRegex, validateRegex, type CompiledRegex };

const cache = new Map<string, CompiledRegex>();

/** Compiled regex with a small process-wide cache (patterns are ≤ 200 chars). */
export function cachedRegex(pattern: string): CompiledRegex {
  let r = cache.get(pattern);
  if (!r) {
    if (cache.size > 2000) cache.clear();
    r = compileRegex(pattern);
    cache.set(pattern, r);
  }
  return r;
}
