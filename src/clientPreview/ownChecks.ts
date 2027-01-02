/** What the models don't look for: text an iPhone turns into links, and the setting Classic Outlook needs on a scaled screen. */
import type { ClientVariant } from './clients';
import type { DrawnFinding } from './models';

/* ---------- Mail on an iPhone: dates, phone numbers and addresses become links ---------- */

type Detector = 'telephone' | 'date' | 'address';
const MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DETECTORS: readonly [Detector, RegExp][] = [
  ['address', /\b\d{1,5}[A-Za-z]?\s+(?:[A-Z][\w'’.-]*\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Square|Sq|Way|Place|Pl|Parkway|Pkwy)\b\.?(?:,?\s+[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2},?\s+(?:[A-Z]{2}\s+\d{5}(?:-\d{4})?|[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}))?/g],
  ['date', new RegExp(`\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\b(?:,?\\s+\\d{4}\\b)?|${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4}\\b)?|\\d{4}-\\d{2}-\\d{2}\\b|\\d{1,2}[/.]\\d{1,2}[/.](?:\\d{4}|\\d{2})\\b|(?:[Tt]oday|[Tt]omorrow|[Tt]onight)\\s+at\\s+\\d{1,2}(?::\\d{2})?(?:\\s?[ap]\\.?m\\b)?)`, 'g')],
  ['telephone', /(?<![\w.,/#$€£-])(?:\+\d{1,3}[\s.-]?(?:\(0?\d{1,4}\)[\s.-]?)?|\(\d{2,5}\)\s?|0|1-(?=8\d\d-)|(?=\d{3}[.-]\d{3}[.-]\d{4}\b))\d{1,5}(?:[\s.-]?\d{2,5}){1,4}(?![\w%/-]|[.,]\d)/g],
];
const digits = (s: string) => s.replace(/\D/g, '').length;

/** What an iPhone would link in `text`: `[start, end, what]`, in order, none over another. */
export function detected(text: string, off: ReadonlySet<string> = new Set()): [number, number, Detector][] {
  const out: [number, number, Detector][] = [];
  for (const [what, re] of DETECTORS) {
    for (const m of text.matchAll(re)) {
      const [from, to] = [m.index, m.index + m[0].length];
      if (what === 'telephone' && (digits(m[0]) < 8 || digits(m[0]) > 15)) continue;
      if (!out.some(([a, b]) => from < b && to > a)) out.push([from, to, what]);
    }
  }
  return out.filter(([, , what]) => !off.has(what)).sort((a, b) => a[0] - b[0]);
}

/** The kinds `<meta name="format-detection">` turns off. */
export function detectionOff(doc: Document): Set<string> {
  const off = new Set<string>();
  doc.querySelectorAll('meta[name="format-detection" i]').forEach((m) => {
    for (const [, what] of (m.getAttribute('content') || '').matchAll(/([a-z]+)\s*=\s*no\b/gi)) off.add(what.toLowerCase());
  });
  return off;
}

const IOS_BLUE = { light: '#007aff', dark: '#0a84ff' };
const NAMES: Record<Detector, [string, string]> = { telephone: ['phone number', 'phone numbers'], date: ['date', 'dates'], address: ['address', 'addresses'] };

/**
 * Puts the links in the drawn email as the iPhone does, so the email's own rules for
 * them (`a[x-apple-data-detectors]`) count, and says which ones came out as links.
 * `keep` false: only says it, the page is left as it was (the X-ray measures it).
 */
export function linkDetected(doc: Document, off: ReadonlySet<string>, dark: boolean, keep: boolean): DrawnFinding | null {
  const win = doc.defaultView;
  if (!win || !doc.body) return null;
  const walk = doc.createTreeWalker(doc.body, 4 /* text */);
  const texts: Text[] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/\d/.test(n.nodeValue!) && !n.parentElement?.closest('a, style, script, textarea, title, svg')) texts.push(n as Text);
  const blue: [Detector, string][] = [];
  const undo: (() => void)[] = [];
  for (const text of texts) {
    const found = detected(text.data, off);
    if (!found.length || !text.parentElement?.getClientRects().length) continue;
    const parent = text.parentElement;
    const was = text.data;
    const around = win.getComputedStyle(parent);
    const pieces = doc.createDocumentFragment();
    let at = 0;
    const links = found.map(([from, to, what]) => {
      const a = doc.createElement('a');
      a.href = `x-apple-data-detectors://${what}`;
      a.setAttribute('x-apple-data-detectors', 'true');
      a.setAttribute('x-apple-data-detectors-type', what);
      a.style.cssText = `color:${dark ? IOS_BLUE.dark : IOS_BLUE.light};text-decoration:underline`;
      a.textContent = was.slice(from, to);
      pieces.append(was.slice(at, from), a);
      at = to;
      return [a, what] as const;
    });
    pieces.append(was.slice(at));
    const nodes = Array.from(pieces.childNodes);
    parent.replaceChild(pieces, text);
    for (const [a, what] of links) if (win.getComputedStyle(a).color !== around.color) blue.push([what, a.textContent!.replace(/\s+/g, ' ')]);
    if (!keep)
      undo.push(() => {
        parent.insertBefore(text, nodes[0]);
        nodes.forEach((n) => n.remove());
      });
  }
  undo.forEach((fn) => fn());
  if (!blue.length) return null;
  const counts = (Object.keys(NAMES) as Detector[]).map((k) => [blue.filter(([what]) => what === k).length, NAMES[k]] as const).filter(([n]) => n);
  const shown = [...new Set(blue.map(([, t]) => `“${t}”`))].slice(0, 3).join(', ');
  return {
    code: 'ios/data-detectors',
    severity: 'warning',
    message: `Mail on an iPhone turns ${counts.map(([n, [one, many]]) => `${n} ${n === 1 ? one : many}`).join(' and ')} into blue links: ${shown}`,
    fix: 'Add to a <style>: a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; }',
    clients: ['apple-mail'],
  };
}

/* ---------- Classic Outlook on a screen at 125% ---------- */

/** Without it, Word scales what CSS says and not what attributes say: tables and pictures come apart on many laptops. */
export function outlookScaling(html: string): DrawnFinding | null {
  const sized = /<(?:table|td|th|img)\b[^>]*\s(?:width|height)\s*=\s*["']?\d+(?!\d*%)/i.test(html);
  if (!sized) return null;
  const set = /<o:PixelsPerInch>\s*96\s*<\/o:PixelsPerInch>/i.test(html);
  if (set && /xmlns:o\s*=/i.test(html)) return null;
  return {
    code: 'outlook/scaling',
    severity: 'warning',
    message: set ? 'Classic Outlook can’t read o:PixelsPerInch: <html> has no xmlns:o' : 'On a Windows screen at 125% or 150%, Classic Outlook can draw tables and pictures at the wrong size: o:PixelsPerInch is missing',
    fix: set
      ? 'Add to <html>: xmlns:o="urn:schemas-microsoft-com:office:office"'
      : 'Add to <head>: <!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]--> and to <html>: xmlns:o="urn:schemas-microsoft-com:office:office"',
    clients: ['outlook'],
  };
}

export const ownChecks = (variant: ClientVariant, html: string): DrawnFinding[] => [variant.client === 'outlook' ? outlookScaling(html) : null].filter((f) => f !== null);
