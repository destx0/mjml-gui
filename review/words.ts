/** How a problem stands, said in a row, a bar and a card alike. */
import type { UiIconName } from '../src/icons';
import { plural, screensOf } from './logic';
import type { Problem } from './types';

export const WHO = { mahmail: 'mahMail', agent: 'Agent', you: 'You' } as const;

export interface Status {
  text: string;
  tone: 'bad' | 'good' | 'warn' | 'plan' | 'none';
  icon?: UiIconName;
}
export const TONE = { bad: 'text-danger', good: 'text-success', warn: 'text-warn', plan: 'text-override', none: 'text-fg-3' } as const;

export function statusOf(p: Problem): Status {
  if (p.state === 'queued') return { text: p.verdict || p.change ? 'Goes back to your agent' : p.who === 'you' ? 'Your comment, not sent' : 'To fix, not sent', tone: 'plan', icon: 'send' };
  if (p.state === 'sent') return { text: 'Sent, not read yet', tone: 'plan', icon: 'clock' };
  if (p.state === 'working') return { text: 'Agent is working on it', tone: 'plan', icon: 'spinner' };
  if (p.state === 'settled') return { text: { good: 'Settled by you', fine: 'Fine as it is', gone: 'Not there any more', old: 'From an earlier round', back: 'Taken back by the agent' }[p.how ?? 'good'], tone: 'none', icon: 'check' };
  const v = p.verdict;
  if (v) {
    if (v.kind === 'fixed') return { text: `Fixed on all ${plural(v.total, 'screen')}`, tone: 'good', icon: 'check' };
    if (v.kind === 'partly') return { text: `Still on ${v.left} of ${plural(v.total, 'screen')}`, tone: 'bad', icon: 'alert' };
    if (v.kind === 'not') return { text: `Not fixed on ${plural(v.left, 'screen')}`, tone: 'bad', icon: 'alert' };
    if (v.kind === 'changed') return { text: `Changed on ${plural(v.total, 'screen')}`, tone: 'warn', icon: 'eye' };
    return { text: 'Nothing looks different', tone: 'bad', icon: 'alert' };
  }
  if (p.change) return { text: p.detail && !p.title.includes(p.detail) ? p.detail : plural(screensOf(p), 'screen'), tone: 'warn' };
  if (p.broke) return { text: plural(screensOf(p), 'screen'), tone: 'bad', icon: 'alert' };
  return { text: plural(screensOf(p), 'screen'), tone: 'none' };
}

export function ago(ms: number, now = Date.now()): string {
  const min = Math.round((now - ms) / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.round(min / 60)} h`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** What a problem is about, as a picture: by its rule, or by its words. */
const ABOUT: [RegExp, UiIconName][] = [
  [/gap|space|distance|spacing|margin|padding/i, 'gap'],
  [/corner|radius/i, 'corners'],
  [/velocity|code|\berror/i, 'code'],
  [/alt|image|picture|logo/i, 'tImage'],
  [/clip|cuts? /i, 'cut'],
  [/edge|align|centre|center/i, 'alignLeft'],
  [/contrast|colou?r|dark|read/i, 'palette'],
  [/width|height|wide|tall/i, 'width'],
  [/text|font|heading|letter|line-height|small/i, 'fontSize'],
  [/button/i, 'tButton'],
];
export function aboutIcon(p: Problem): UiIconName {
  if (p.who === 'you') return 'pin';
  const said = [p.rule, p.change ? (p.detail ?? '') : '', p.title];
  for (const s of said) for (const [re, icon] of ABOUT) if (s && re.test(s)) return icon;
  return p.change ? 'compare' : 'alert';
}
/** The same colour for the same name, always. */
export const hueOf = (name: string) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
/** `Claude Code` → `CC`, `Codex` → `CX`. */
export const initials = (name: string) => {
  const w = name.split(' · ')[0].split(/\s+/);
  return (w.length > 1 ? w[0][0] + w[1][0] : name[0] + (/[^aeiou]$/i.test(w[0]) ? w[0].at(-1)! : (w[0][1] ?? ''))).toUpperCase();
};
