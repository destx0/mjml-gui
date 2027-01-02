/** Edits whose every effect is known, faults that are planted, and the odd ones in a long row of likes. */
import { random } from './emails.mjs';

const swap = (line, from, to) => (typeof from === 'string' ? line.includes(from) : from.test(line)) && line.replace(from, to);

/**
 * Many edits at once in an email of `makeEmail`, each on a thing of its own:
 * `{ source, edits: [{ what, t, key, has }] }`. `key`: what compare has to
 * call it; `has`: what it has to say of it.
 */
export function editEmail(email, seed = 1, each = 4) {
  const r = random(seed);
  const lines = email.source.split('\n');
  const used = new Set();
  const edits = [];
  const fits = (t) => t.only === undefined && !t.row && !used.has(t) && email.lineOf(t.mark);
  const way = (...ways) => (t) => ways.includes(t.way);
  const edit = (what, kind, key, test, change, has = () => '') => {
    const list = email.things.filter((t) => t.kind === kind && fits(t) && test(t));
    for (let done = 0; done < each && list.length; ) {
      const t = list.splice(r.int(0, list.length - 1), 1)[0];
      const at = email.lineOf(t.mark) - 1;
      const now = change(lines[at], t);
      if (!now || now === lines[at]) continue;
      lines[at] = now;
      used.add(t);
      edits.push({ what, t, key, has: has(t) });
      done++;
    }
  };
  // Each its own: a box in a box of the same colour is none.
  const tint = (t) => `#FDE2${(email.things.indexOf(t) % 256).toString(16).padStart(2, '0').toUpperCase()}`;
  const inline = way('inline', 'em', 'unitless', 'short');
  edit('colour of a text', 'text', 'color', (t) => inline(t) && !t.styles.length, (l) => swap(l, /;color:[^;]+;/, ';color:#B00B1E;'), () => '#B00B1E');
  edit('colour a shade away', 'text', 'color', (t) => way('inline')(t) && !t.styles.length && t.props.color !== '#000000', (l, t) => swap(l, /;color:[^;]+;/, `;color:${t.props.color.slice(0, 6)}${t.props.color[6] === '0' ? '1' : '0'};`));
  edit('size of a text', 'text', 'font-size', (t) => way('inline')(t) && !t.styles.length, (l, t) => swap(l, `font-size:${t.props['font-size']}px`, `font-size:${t.props['font-size'] + 1}px`), (t) => `${t.props['font-size']} → ${t.props['font-size'] + 1}`);
  edit('weight', 'text', 'font-weight', (t) => way('inline')(t) && !t.styles.length && t.props['font-weight'] === 400, (l) => swap(l, 'font-weight:400', 'font-weight:700'), () => '400 → 700');
  edit('a typo in the words', 'text', 'words', (t) => way('inline', 'class')(t) && !t.styles.length, (l, t) => swap(l, t.name, t.name.replace(/[aeiou]/, '')), (t) => t.name.slice(0, 20));
  edit('a look in the middle', 'text', 'styles', (t) => t.styles?.some((s) => s.has['font-style'] || s.has['text-decoration'] === 'line-through'), (l) => swap(l, /<span style="[^"]*">/, '<span style="color:#00AA00">'), () => '#00AA00');
  edit('a link in the middle', 'text', 'href', (t) => t.styles?.some((s) => s.has.href), (l) => swap(l, '/in-text/', '/wrong-page/'), () => 'wrong-page');
  edit('room under a text', 'text', 'gap-below', (t) => inline(t) && !t.styles.length && email.gaps.some((g) => g.from === t && g.parts.some((p) => p.kind === 'margin' && p.mark === t.mark)), (l) => swap(l, /margin:(\d+)px 0 30px/, 'margin:$1px 0 47px'), () => '');
  edit('where a button goes', 'button', 'href', way('link', 'vml', 'nested', 'ghost', 'wide'), (l) => swap(l, /href="https:\/\/example\.com\/go\/([^"]+)" (target|style)/, 'href="https://example.com/gone/$1" $2'), () => '/gone/');
  edit('colour of a button', 'button', 'background', way('link', 'vml', 'nested', 'wide'), (l) => swap(l, /background(-color)?:[^;]+;/, 'background:#123456;'), () => '#123456');
  edit('room in a button', 'button', 'padding', way('link', 'nested'), (l) => swap(l, /padding:(\d+)px (\d+)px/, (_, a, b) => `padding:${+a + 2}px ${b}px`));
  edit('corners of a button', 'button', 'corners', (t) => way('link', 'nested', 'ghost')(t) && t.props.corners === 8, (l) => swap(l, 'border-radius:8px', 'border-radius:3px'), () => '8 → 3');
  edit('corners of a box', 'box', 'corners', (t) => t.props.corners === 12, (l) => swap(l, 'border-radius:12px', 'border-radius:2px'), () => '12 → 2');
  edit('colour of a box', 'box', 'background', (t) => t.mark !== 'main' && t.props.shadow === 'none', (l, t) => swap(l, /background:[^;]+;/, `background:${tint(t)};`), (t) => tint(t));
  edit('another picture', 'image', 'src', () => true, (l) => swap(l, /src="pic(\d)\.gif"/, (_, n) => `src="pic${(+n % 8) + 1}.gif"`));
  edit('alt text', 'image', 'alt', (t) => t.props.alt, (l, t) => swap(l, `alt="${t.props.alt}"`, 'alt="Something else"'), () => 'Something else');
  edit('size of a picture', 'image', 'width', (t) => t.props.width === 24, (l) => swap(l, 'width="24"', 'width="20"'), () => '24 → 20');
  return { source: lines.join('\n'), edits };
}

/** What a thing that was not touched may still change in: where it is, and what it holds. (A see-through colour goes with what is behind it.) */
export const KNOCK_ON = ['gap-below', 'gap-right', 'height', 'width', 'left', 'background'];

/**
 * A long campaign: `n` offers that are all alike, but for the ones that are
 * odd: `{ source, odd: [{ name, prop }] }`.
 */
export function campaign({ n = 30, odd = true } = {}) {
  const planted = [];
  const rows = [];
  const places = Object.fromEntries(['corners', 'colour', 'heading', 'box', 'size', 'gap', 'shift', 'tall'].map((k, i) => [k, Math.floor(((i + 0.5) / 8) * n)]));
  const own = (i, key, was, is, kind, name, prop) => {
    if (!odd || places[key] !== i) return was;
    planted.push({ key, kind, name, prop });
    return is;
  };
  for (let i = 0; i < n; i++) {
    const id = String(i + 101);
    const [h, p, b] = [`Offer h${id}`, `Words about it p${id}`, `Choose b${id}`];
    rows.push(`<tr><td style="padding:0 24px 24px ${own(i, 'shift', 24, 28, 'box', h, 'left edge')}px">
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td style="background:#F4F6F8;border-radius:${own(i, 'box', 12, 8, 'box', h, 'corners')}px;padding:20px">
<h2 style="margin:0 0 ${own(i, 'gap', 8, 14, 'text', h, 'gap-below')}px;font-size:20px;line-height:26px;color:${own(i, 'heading', '#1A2B3C', '#1A2B6C', 'text', h, 'color')}">${h}</h2>
<p style="margin:0 0 16px;font-size:${own(i, 'size', 15, 14, 'text', p, 'font-size')}px;line-height:22px;color:#444444">${p}</p>
<table cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td style="background:${own(i, 'colour', '#0A6640', '#0A6650', 'button', b, 'background')};border-radius:${own(i, 'corners', 6, 0, 'button', b, 'corners')}px;padding:${own(i, 'tall', 12, 10, 'button', b, 'height')}px 24px"><a href="https://example.com/${id}" style="font:bold 15px/20px Arial;color:#ffffff;text-decoration:none">${b}</a></td></tr></table>
</td></tr></table>
</td></tr>`);
  }
  return { source: `<!doctype html><html><head><meta charset="utf-8"><title>Campaign</title></head><body style="margin:0;font-family:Arial"><div style="display:none">Preview</div>\n<table width="600" align="center" cellpadding="0" cellspacing="0">\n${rows.join('\n')}\n</table></body></html>`, odd: planted, pictures: 1 };
}

/** Faults in the middle of a long email, and a good twin of each: `{ rows, faults: [{ name, says }], fine: [name] }`. */
export function faults() {
  const wrap = (s) => `<tr><td style="padding:16px 24px">\n${s}\n</td></tr>`;
  const text = (name, size = 16) => `<p style="margin:0;font-size:${size}px;line-height:24px;color:#333333">${name}</p>`;
  const box = (name, table, cell, inner = '') => `<table width="100%" cellpadding="0" cellspacing="0" style="${table}"><tr><td style="background:#EAF4FF;padding:20px;${cell}">${inner}${text(name)}</td></tr></table>`;
  const gif = '<img src="pic1.gif" width="80" height="40" style="display:block"';
  const list = [
    ['tiny', text('Tiny f0001', 8), /hard to read/],
    ['tiny words', `<p style="margin:0;font-size:16px;line-height:24px">Usual f0002 <span style="font-size:7px">and tiny words</span></p>`, /hard to read/],
    ['no alt', `<table><tr><td>${gif}></td></tr></table>${text('After f0003')}`, /no alt text/, 'pic1.gif'],
    ['collapsed corners', box('Square f0004', 'border-collapse:collapse', 'border:1px solid #888888;border-radius:10px'), /corners set to 10 don't show/],
    ['covered corners', `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td style="border-radius:14px;background:#EAF4FF"><table width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#FFE4E6;padding:20px">${text('Covered f0005')}</td></tr></table></td></tr></table>`, /corners set to 14 don't show/],
    ['cut off', `<div style="height:20px;overflow:hidden">${text('Seen f0006')}${text('Cut f0007')}</div>`, /Cut off by/, 'Cut f0007'],
  ];
  const good = [text('Small f0011', 12), box('Round f0012', 'border-collapse:separate', 'border:1px solid #888888;border-radius:10px'), `<table><tr><td>${gif} alt=""></td></tr></table>`, `<div style="height:24px;overflow:hidden">${text('Whole f0013')}</div>`];
  return { rows: [...list.map((l) => wrap(l[1])), ...good.map(wrap)], faults: list.map(([what, , says, name]) => ({ what, says, name: name ?? '' })), fine: ['f0011', 'f0012', 'f0013'] };
}
