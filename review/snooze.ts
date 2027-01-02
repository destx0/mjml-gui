/** Put off until later: the times to choose from, and how one is said. */
import type { Problem } from './types';

/** `true`: until the person brings it back. */
export type Until = number | true;

const at9 = (now: number, days: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return d.setHours(9, 0, 0, 0);
};
/** `Mon 09:00`; of another week the date too, of today only the time. */
export function whenText(at: number, now: number): string {
  const time = new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (new Date(at).toDateString() === new Date(now).toDateString()) return time;
  return `${new Date(at).toLocaleDateString(undefined, at - now < 6 * 86_400_000 ? { weekday: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}
export function snoozeTimes(now: number): { label: string; aside?: string; until: Until }[] {
  const monday = (8 - new Date(now).getDay()) % 7 || 7;
  return [
    { label: 'In 3 hours', until: now + 3 * 3_600_000 },
    { label: 'Tomorrow', until: at9(now, 1) },
    ...(monday > 1 ? [{ label: 'Next week', until: at9(now, monday) }] : []),
  ]
    .map((t) => ({ ...t, aside: whenText(t.until, now) }) as { label: string; aside?: string; until: Until })
    .concat({ label: 'Until I bring it back', until: true });
}
export const snoozeText = (p: Pick<Problem, 'snoozed'>, now: number) => (!p.snoozed ? '' : p.snoozed === true ? 'Snoozed' : `Snoozed until ${whenText(p.snoozed, now)}`);
