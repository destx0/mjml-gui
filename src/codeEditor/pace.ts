/**
 * How long a check waits after an edit: next to nothing while it is quick,
 * a few times its own cost when it isn't, so typing never waits for it.
 */
export const pace = (lastCost: number, min = 0, max = 350) => Math.max(min, lastCost <= 6 ? 0 : Math.min(max, Math.round(lastCost * 3)));
