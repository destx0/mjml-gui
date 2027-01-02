/** What the inboxes make of what is written, declaration by declaration, and what can be done about it. */
import { analyzeSource } from '../compat/analyze';
import { alternativeFor, compatData, shortClients, targetsFor } from '../compat/data';
import { diagnose, type CompatIssue } from '../compat/diagnose';
import { compatSettings } from '../compat/settings';
import type { NewDecl } from './edits';
import type { IDecl, INode } from './types';

export interface Trouble {
  slug: string;
  title: string;
  severity: CompatIssue['severity'];
  /** `Outlook Windows, Gmail`. */
  who: string;
  /** Fails there, or works in part. */
  fails: boolean;
  /** What to use instead, in words. */
  instead?: string;
}

const known = new Map<string, Trouble[]>();
let knownFor = '';

function ask(snippet: string, opts: { mah?: boolean; stylesheet?: boolean }): Trouble[] {
  if (!compatData()) return [];
  const { families } = compatSettings();
  const now = families.join();
  if (now !== knownFor) {
    known.clear();
    knownFor = now;
  }
  const key = `${opts.mah ? 'm' : ''}${opts.stylesheet ? 's' : ''}|${snippet}`;
  let out = known.get(key);
  if (!out) {
    const targets = targetsFor(families);
    const seen = new Set<string>();
    out = diagnose(snippet, { families, hits: analyzeSource(snippet, opts), ...opts }).flatMap((i): Trouble[] => {
      if (seen.has(i.feature.slug)) return [];
      seen.add(i.feature.slug);
      const fails = i.verdict.no.length > 0;
      return [{ slug: i.feature.slug, title: i.feature.title, severity: i.severity, who: shortClients(fails ? i.verdict.no : i.verdict.partial, targets), fails, instead: alternativeFor(i.feature.slug) }];
    });
    known.set(key, out);
  }
  return out;
}

/** Tags the compiler makes tables of are asked about as what they are. */
export function declTroubles(n: INode, d: IDecl, where: { mah: boolean; sheet: boolean }): Trouble[] {
  if (d.off) return [];
  const css = `${d.name}:${(d.final ?? d.value).replace(/"/g, "'")}`;
  if (where.sheet && where.mah) return ask(`.x{${css}}`, { stylesheet: true });
  const tag = where.mah && /^[A-Z]/.test(n.tag) ? 'box' : n.tag;
  return ask(`<${tag} style="${css}">`, { mah: where.mah });
}

export interface Fix {
  /** What it does, for its button. */
  label: string;
  /** Put in the place of the declaration. */
  value?: string;
  /** Written after it. */
  add?: NewDecl[];
}

const channel = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
function toHex(color: string, over: string): string | undefined {
  const rgb = (s: string) => {
    const m = /rgba?\(([^)]+)\)/.exec(s);
    return m?.[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x)));
  };
  const [c, b] = [rgb(color), rgb(over) || [255, 255, 255]];
  if (!c || c.length < 3 || c.some(Number.isNaN)) return undefined;
  const a = c[3] ?? 1;
  return `#${[0, 1, 2].map((i) => channel(c[i] * a + b[i] * (1 - a))).join('')}`;
}

/** The colour behind an element. */
function behind(el: Element): string {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const c = p.ownerDocument.defaultView!.getComputedStyle(p).backgroundColor;
    if (c && !/^rgba\(.*,\s*0\)$|^transparent$/.test(c)) return c;
  }
  return 'rgb(255, 255, 255)';
}

/** The browser's reading of one value, on the element itself. */
function reads(el: Element, name: string, value: string): string {
  const probe = el.ownerDocument.createElement('span');
  probe.style.cssText = `position:absolute;visibility:hidden;${name}:${value} !important`;
  (el.matches('table,tbody,thead,tr,img,br,hr,input') ? el.parentElement || el : el).append(probe);
  const out = el.ownerDocument.defaultView!.getComputedStyle(probe).getPropertyValue(name);
  probe.remove();
  return out;
}

/** `1em 5%` of an element with letters of 14px: `14px 5%`. The page's own letters are measured from the browser's 16px. */
function inPx(el: Element, name: string, value: string): string {
  const win = el.ownerDocument.defaultView!;
  const top = el.ownerDocument.documentElement;
  const size = (at: Element) => parseFloat(win.getComputedStyle(at).fontSize) || 16;
  const of: Record<string, number> = { em: size(el), rem: name === 'font-size' && el === top ? 16 : size(top), vw: win.innerWidth / 100, vh: win.innerHeight / 100 };
  return value.replace(/(-?(?:\d+\.?\d*|\.\d+))(rem|em|vw|vh)\b/g, (_, n: string, by: string) => `${Math.round(Number(n) * of[by] * 10) / 10}px`);
}

/** Only what looks the same afterwards. */
export function fixFor(d: IDecl, all: IDecl[], el: Element | undefined): Fix | undefined {
  const value = d.final ?? d.value;
  if (d.off || /\$!?[a-z{]/i.test(value)) return undefined;
  const has = (name: string) => all.some((x) => !x.off && x.name === name);
  if (d.name === 'display' && value === 'none' && !has('mso-hide')) return { label: 'Hide it in Outlook too', add: [{ name: 'mso-hide', value: 'all' }] };
  if (d.name === 'line-height' && /px$/.test(value) && !has('mso-line-height-rule')) return { label: 'Keep it exact in Outlook', add: [{ name: 'mso-line-height-rule', value: 'exactly' }] };
  if (!el) return undefined;
  const unit = /(^|[\s(,+*/-])-?[\d.]+(rem|em|vw|vh)\b/.test(value) && /^(font-size|width|height|(max|min)-(width|height)|(margin|padding)(-\w+)?|letter-spacing|border-radius)$/.test(d.name);
  if (unit && !(d.name === 'font-size' && /em$/.test(value) && !/rem$/.test(value))) {
    const px = inPx(el, d.name, value);
    if (px !== value) return { label: `Write it as ${px}`, value: px };
  }
  if (/^(color|background-color|border(-\w+)?-color)$/.test(d.name) && (/^(rgb|hsl)a?\(/i.test(value) || /^#([0-9a-f]{4}|[0-9a-f]{8})$/i.test(value))) {
    const hex = toHex(reads(el, 'color', value), behind(el));
    if (hex) return { label: `Write it as ${hex}`, value: hex };
  }
  return undefined;
}
