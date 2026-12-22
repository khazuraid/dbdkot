import type { SQL } from 'drizzle-orm';
import { and, or } from 'drizzle-orm';

/**
 * Non-optional combinators for Drizzle conditions.
 *
 * `and()` and `or()` are declared as returning `SQL | undefined`, because with
 * zero arguments they have nothing to combine. Everywhere in this codebase the
 * call sites pass at least one condition and then immediately dereference the
 * result, which forced a `!` at each site — an assertion the compiler could not
 * check and the reader could not verify.
 *
 * These wrappers make the invariant explicit and fail loudly instead of
 * producing `and(undefined)` downstream, where the failure would surface as a
 * confusing SQL syntax error much further away from the bug.
 */
function requireConditions(
    helper: 'and' | 'or',
    conditions: unknown[],
): void {
    if (conditions.length === 0) {
        throw new Error(`${helper}() requires at least one condition`);
    }
}

/** `and(...)` guaranteed to return a condition. */
export function andAll(...conditions: Parameters<typeof and>): SQL {
    requireConditions('and', conditions);
    const combined = and(...conditions);
    if (!combined) {
        throw new Error('and() produced no condition');
    }
    return combined;
}

/** `or(...)` guaranteed to return a condition. */
export function orAny(...conditions: Parameters<typeof or>): SQL {
    requireConditions('or', conditions);
    const combined = or(...conditions);
    if (!combined) {
        throw new Error('or() produced no condition');
    }
    return combined;
}
