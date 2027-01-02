/**
 * Long, awkward emails whose right answers are known: each part writes down
 * what it is (px, colours, corners, where a gap comes from) while it writes
 * its code. Nothing of the X-ray is used here, so the two can be compared.
 *
 * Every length is a pair, [on a desktop, on a phone]: `null` is "not there".
 */

/** The same numbers for the same seed, on every computer. */
export function random(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (a, b) => a + Math.floor(next() * (b - a + 1));
  return { next, int, pick: (list) => list[int(0, list.length - 1)], maybe: (p) => next() < p };
}

const WORDS = 'plan offer letter income saving review choice market option payment annual family future health travel garden winter summer silver golden simple secure monthly account balance support journey partner member reward'.split(' ');
const DARK = ['#1A2B3C', '#333333', '#0B3D2E', '#4A1D5C', '#5B1A1A', '#22313F', '#000000'];
const PALE = ['#FFFFFF', '#F4F6F8', '#FFF7E6', '#EAF4FF', '#F3ECFA', '#E9F7EF'];
const STRONG = ['#0A6640', '#9B1C1C', '#1F4FD8', '#6D28D9', '#8A4B08', '#0F172A'];
const both = (v) => [v, v];
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

/** One colour the ways people write it. */
const written = (r, hex) => {
  const [a, b, c] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const ways = [hex, hex.toLowerCase(), `rgb(${a}, ${b}, ${c})`, `rgb(${a},${b},${c})`];
  if (hex === '#FFFFFF') ways.push('#fff', 'white');
  if (hex === '#333333') ways.push('#333');
  if (hex === '#000000') ways.push('#000', 'black');
  return r.pick(ways);
};

/**
 * `sections`: how many. `velocity`: loops, conditions and values too (a .vm
 * with its data). `fixed`: nothing for phones in it, so they shrink it.
 * `seed`: another one is another email.
 */
export function makeEmail({ seed = 1, sections = 40, velocity = false, fixed = false } = {}) {
  const r = random(seed);
  const css = [];
  const phone = [];
  const things = [];
  const gaps = [];
  const absent = [];
  const data = {};
  let count = 0;
  /** Names nothing else is part of. */
  const tag = (kind) => `${kind}${String(++count).padStart(4, '0')}`;
  const words = (n) => Array.from({ length: n }, () => r.pick(WORDS)).join(' ');
  const title = (n = 2) => {
    const w = `${words(n)} ${tag('x')}`;
    return w[0].toUpperCase() + w.slice(1);
  };
  const at = () => tag('m');
  /** A thing that is seen. `props`: what each width has; one value is for both. */
  const thing = (kind, name, mark, props, more = {}) => {
    const t = { kind, name, mark, props, ...more };
    things.push(t);
    return t;
  };
  /** A length that is another one on a phone, in some of them. */
  const pad = (list) => {
    const d = r.pick(list);
    return r.maybe(0.3) ? [d, r.pick(list)] : both(d);
  };
  /** `padding` of a cell, its phone values by a class of its own. Gives its attributes. */
  const padded = (sides, mark, style = '', cls = '') => {
    const d = sides.map((s) => s[0]);
    const m = sides.map((s) => s[1]);
    const names = [cls];
    if (d.join() !== m.join()) {
      const c = `c${mark}`;
      names.push(c);
      phone.push(`.${c} { padding: ${m.map((v) => `${v}px`).join(' ')} !important; }`);
    }
    const c = names.filter(Boolean).join(' ');
    return `data-m="${mark}"${c ? ` class="${c}"` : ''} style="padding:${d.map((v) => `${v}px`).join(' ')};${style}"`;
  };
  const part = (kind, px, mark) => ({ kind, px, mark });
  const nothing = { parts: [] };
  /** What a narrow phone has room for there. */
  const room = (c) => 345 - (c.l[1] ?? 90) - (c.r[1] ?? 90);

  /*
   * A block: { html, first, last, top, bottom }. `top`: what is between its
   * own upper edge and its first thing; without a `first` it is only space.
   * `c`: where it stands: { l, r (to the email's sides), w (wide), bg }.
   */

  const textProps = (o, c) => ({ 'font-size': o.size, 'line-height': o.line, 'font-weight': o.weight, color: o.color, background: c.bg, 'edge-left': c.l, 'edge-right': c.r, ...o.more });

  /** A text element in one of the ways its looks are set. */
  function text(c, { tagNames = ['p', 'div', 'h3'], margin = '0', size, extra = '', align } = {}) {
    const mark = at();
    const name = title(r.int(1, 2));
    const o = { size: size ?? r.pick([12, 13, 14, 15, 16, 18, 20, 24, 28]), weight: r.pick([400, 400, 400, 700, 600]), color: r.pick(DARK), more: {} };
    o.line = o.size + r.pick([4, 6, 8, 10]);
    const el = r.pick(tagNames);
    const colour = written(r, o.color);
    const way = r.pick(['inline', 'inline', 'class', 'short', 'em', 'unitless', 'important', 'font', 'twice']);
    let style = `margin:${margin};`;
    let cls = '';
    let inner = name;
    let setBy = { color: mark, 'font-size': mark };
    if (way === 'class') {
      cls = `k${mark}`;
      css.push(`.${cls} { font-size: ${o.size}px; line-height: ${o.line}px; font-weight: ${o.weight}; color: ${colour}; }`);
      setBy = { color: `.${cls} {`, 'font-size': `.${cls} {` };
    } else if (way === 'twice') {
      // A rule that loses to a later and stronger one.
      cls = `k${mark}`;
      css.push(`.${cls} { color: #ff00ff; font-size: 40px; }`, `td .${cls}, .never { color: ${colour}; font-size: ${o.size}px; }`);
      style += `line-height:${o.line}px;font-weight:${o.weight};`;
      setBy = { color: `td .${cls}, .never {`, 'font-size': `td .${cls}, .never {` };
    } else if (way === 'important') {
      cls = `k${mark}`;
      css.push(`.${cls} { color: ${colour} !important; }`);
      style += `font-size:${o.size}px;line-height:${o.line}px;font-weight:${o.weight};color:#ff00ff;`;
      setBy = { color: `.${cls} {`, 'font-size': mark };
    } else if (way === 'short') style += `font:${o.weight} ${o.size}px/${o.line}px Arial,sans-serif;color:${colour};`;
    else if (way === 'em') style += `font-size:${o.size / 16}em;line-height:${o.line}px;font-weight:${o.weight};color:${colour};`;
    else if (way === 'unitless') {
      o.line = o.size * 1.5;
      style += `font-size:${o.size}px;line-height:1.5;font-weight:${o.weight};color:${colour};`;
    } else if (way === 'font') {
      style += `font-size:${o.size}px;line-height:${o.line}px;font-weight:${o.weight};`;
      inner = `<font color="${o.color}">${name}</font>`;
      setBy = null;
    } else style += `font-size:${o.size}px;line-height:${o.line}px;font-weight:${o.weight};color:${colour};`;
    if (align) {
      style += `text-align:${align};`;
      o.more['text-align'] = align;
    }
    const styles = [];
    let full = name;
    if (r.maybe(0.25)) {
      // Words in the middle with a look of their own.
      const w = tag('y');
      const s = r.pick([
        { css: 'color:#C00000', has: { color: '#C00000' } },
        { css: 'font-weight:700;color:#0A6640', has: { color: '#0A6640', 'font-weight': 700 } },
        { css: 'font-style:italic', has: { 'font-style': 'italic' } },
        { css: 'text-decoration:line-through', has: { 'text-decoration': 'line-through' } },
        { css: 'font-size:10px;line-height:12px', has: { 'font-size': 10 } },
      ]);
      inner += ` <span style="${s.css}">${w}</span>`;
      full += ` ${w}`;
      styles.push({ words: w, has: s.has });
    }
    if (r.maybe(0.12)) {
      const w = tag('z');
      const href = `https://example.com/in-text/${w}`;
      inner += ` <a href="${href}" style="color:#1F4FD8;text-decoration:underline">${w}</a>`;
      full += ` ${w}`;
      styles.push({ words: w, has: { href, color: '#1F4FD8', 'text-decoration': 'underline' } });
    }
    const t = thing('text', full, mark, textProps(o, c), { styles, setBy, lines: 1, way, ...(c.loose ? { loose: true } : {}), ...(way === 'em' ? { relative: true } : {}) });
    return { t, mark, html: `<${el} data-m="${mark}"${cls ? ` class="${cls}"` : ''} style="${style}${extra}">${inner}</${el}>` };
  }

  /** Two to five texts with margins that meet: the larger one counts. */
  function stack(c) {
    const n = r.int(2, 4);
    const [t, b] = [pad([0, 8, 16, 24]), pad([0, 8, 12])];
    const cell = at();
    const rows = [];
    let before = null;
    let first;
    let last;
    for (let i = 0; i < n; i++) {
      const up = i ? r.pick([0, 0, 6, 10, 20]) : 0;
      const down = r.pick([0, 8, 12, 16, 30]);
      const e = text(c, { margin: `${up}px 0 ${down}px` });
      if (before) {
        const px = Math.max(before.down, up);
        gaps.push({ from: before.t, to: e.t, px: both(px), parts: px && before.down !== up ? [part('margin', both(px), before.down > up ? before.mark : e.mark)] : [] });
      }
      rows.push(e.html);
      first ??= e.t;
      last = e.t;
      before = { ...e, down };
    }
    return {
      html: `<table ${TABLE} width="100%"><tr><td ${padded([t, both(0), b, both(0)], cell)}>\n${rows.join('\n')}\n</td></tr></table>`,
      first,
      last,
      top: { parts: [part('padding', t, cell)] },
      bottom: { parts: [part('margin', both(before.down), before.mark), part('padding', b, cell)] },
    };
  }

  function button(c) {
    const mark = at();
    const name = title(1);
    const href = `https://example.com/go/${name.split(' ').pop()}`;
    const size = r.pick([14, 15, 16, 18]);
    const line = size + r.pick([4, 6, 8]);
    const [y, x] = [r.pick([8, 10, 12, 14]), r.pick([18, 24, 30, 36])];
    const bg = r.pick(STRONG.filter((s) => s !== c.bg));
    const corners = r.pick([0, 4, 6, 8, 12, 24, 40]);
    const shown = Math.min(corners, (line + 2 * y) / 2);
    const font = `font:bold ${size}px/${line}px Arial,sans-serif;`;
    const [t, b] = [pad([0, 8, 16, 20]), pad([0, 10, 24])];
    const cell = at();
    const align = r.pick(['left', 'left', 'center', 'right']);
    const way = r.pick(['link', 'cell', 'cell-link', 'border', 'ghost', 'vml', 'wide', 'nested']);
    const props = { background: bg, color: '#FFFFFF', corners: shown, height: line + 2 * y, padding: `${y} ${x}`, 'font-size': size, 'line-height': line, 'font-weight': 700, href, border: 'none' };
    const link = (style, inner = name) => `<a data-m="${mark}" href="${href}" target="_blank" style="display:inline-block;${font}text-decoration:none;color:#ffffff;${style}">${inner}</a>`;
    const r8 = corners ? `border-radius:${corners}px;` : '';
    let code;
    if (way === 'link') code = link(`background:${written(r, bg)};padding:${y}px ${x}px;${r8}`);
    else if (way === 'nested') code = link(`background-color:${bg};padding:${y}px ${x}px;${r8}`, `<span style="color:#ffffff"><strong style="font-weight:bold">${name}</strong></span>`);
    else if (way === 'vml')
      code = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${href}" style="height:${props.height}px;v-text-anchor:middle;width:200px" fillcolor="${bg}"><center style="color:#ffffff">${name}</center></v:roundrect><![endif]-->\n<!--[if !mso]><!-->${link(`background:${bg};padding:${y}px ${x}px;${r8}`)}<!--<![endif]-->`;
    else if (way === 'border') {
      code = link(`background:${bg};border:${y}px solid ${bg};border-left-width:${x}px;border-right-width:${x}px;${r8}`);
      props.padding = '0';
      delete props.border;
    } else if (way === 'ghost') {
      const own = bg;
      code = `<a data-m="${mark}" href="${href}" style="display:inline-block;${font}text-decoration:none;color:${own};border:2px solid ${own};padding:${y - 2}px ${x - 2}px;${r8}">${name}</a>`;
      Object.assign(props, { background: 'none', color: own, border: `2 solid ${own}`, padding: `${y - 2} ${x - 2}` });
    } else if (way === 'wide') {
      code = `<a data-m="${mark}" href="${href}" style="display:block;${font}text-decoration:none;text-align:center;color:#ffffff;background:${bg};padding:${y}px ${x}px;${r8}">${name}</a>`;
      delete props.padding;
      Object.assign(props, { 'edge-left': c.l, 'edge-right': c.r, width: [c.w, null] });
    } else {
      const inCell = way === 'cell' ? `padding:${y}px ${x}px;` : '';
      const inLink = way === 'cell' ? '' : `padding:${y}px ${x}px;`;
      code = `<table ${TABLE} align="${align}" style="border-collapse:separate"><tr><td data-m="${mark}" bgcolor="${bg}" style="${inCell}${r8}${font}">\n<a href="${href}" style="display:${way === 'cell' ? 'inline' : 'block'};${font}text-decoration:none;color:#ffffff;${inLink}">${name}</a>\n</td></tr></table>`;
    }
    const t_ = thing('button', name, mark, props, { way });
    return {
      html: `<table ${TABLE} width="100%"><tr><td align="${align}" ${padded([t, both(0), b, both(0)], cell, font)}>\n${code}\n</td></tr></table>`,
      first: t_,
      last: t_,
      top: { parts: [part('padding', t, cell)] },
      bottom: { parts: [part('padding', b, cell)] },
    };
  }

  /** Nothing but room, in one of the ways people make it. */
  function space() {
    const h = r.pick([10, 15, 20, 32, 40]);
    const mark = at();
    const way = r.pick(['cell', 'div', 'nbsp', 'rows', 'class']);
    let html;
    let m = h;
    if (way === 'cell') html = `<table ${TABLE} width="100%"><tr><td data-m="${mark}" height="${h}" style="height:${h}px;font-size:0;line-height:0">&nbsp;</td></tr></table>`;
    else if (way === 'div') html = `<div data-m="${mark}" style="height:${h}px;line-height:${h}px;font-size:1px">&#8202;</div>`;
    else if (way === 'nbsp') html = `<div data-m="${mark}" style="font-size:${h}px;line-height:${h}px">&nbsp;</div>`;
    else if (way === 'rows') html = `<table ${TABLE} width="100%"><tr><td data-m="${mark}" style="padding-top:${h}px"></td></tr></table>`;
    else {
      m = h / 2;
      phone.push(`.c${mark} { height: ${m}px !important; line-height: ${m}px !important; }`);
      html = `<div data-m="${mark}" class="c${mark}" style="height:${h}px;line-height:${h}px;font-size:1px">&nbsp;</div>`;
    }
    return { html, top: { parts: [part(way === 'rows' ? 'room' : 'spacer', [h, m], mark)] } };
  }

  function rule(c) {
    const mark = at();
    const [t, b, h] = [pad([0, 12, 20]), pad([0, 12, 20]), r.pick([1, 2, 4])];
    const color = r.pick(['#C8D0D8', '#0A6640', '#999999']);
    const cell = at();
    const way = r.pick(['border', 'bg', 'hr']);
    const inner = {
      border: `<table ${TABLE} width="100%"><tr><td data-m="${mark}" style="border-top:${h}px solid ${color};font-size:0;line-height:0;height:0"></td></tr></table>`,
      bg: `<table ${TABLE} width="100%"><tr><td data-m="${mark}" height="${h}" bgcolor="${color}" style="height:${h}px;font-size:0;line-height:0">&nbsp;</td></tr></table>`,
      hr: `<hr data-m="${mark}" style="border:0;height:${h}px;background:${color};margin:0">`,
    }[way];
    const line = thing('line', '', mark, { height: h, 'edge-left': c.l, 'edge-right': c.r, ...(way === 'border' ? {} : { background: color }) }, { way });
    return {
      html: `<table ${TABLE} width="100%"><tr><td ${padded([t, both(0), b, both(0)], cell)}>${'\n'}${inner}${'\n'}</td></tr></table>`,
      first: line,
      last: line,
      top: { parts: [part('padding', t, cell)] },
      bottom: { parts: [part('padding', b, cell)] },
    };
  }

  const PICTURES = 8;
  /** The code of a picture, and the thing. */
  function image(c, w, h, { style = 'display:block', corners = 0, cls = '', props = {} } = {}) {
    const mark = at();
    const src = `pic${r.int(1, PICTURES)}.gif`;
    const kind = r.pick(['alt', 'alt', 'alt', 'none', 'empty']);
    const alt = kind === 'alt' ? title(1) : kind === 'empty' ? '' : null;
    const t = thing('image', alt || src, mark, { width: w, height: h, alt, src, corners, ...props });
    return { t, html: `<img data-m="${mark}"${cls ? ` class="${cls}"` : ''} src="${src}"${alt === null ? '' : ` alt="${alt}"`} width="${w}" height="${h}" style="${style};border:0;${corners ? `border-radius:${corners}px;` : ''}">` };
  }

  function picture(c) {
    const [t, b] = [pad([0, 10, 20]), pad([0, 14])];
    const cell = at();
    const [w, h] = [r.pick([60, 120, 200, 240].filter((v) => v <= Math.min(c.w, room(c)))) ?? 40, r.pick([40, 60, 90])];
    const linked = r.maybe(0.4);
    const href = `https://example.com/pic/${tag('p')}`;
    const p = image(c, w, h, { corners: r.pick([0, 0, 8, 16]), props: { 'edge-left': c.l, ...(linked ? { href } : {}) } });
    return {
      html: `<table ${TABLE} width="100%"><tr><td ${padded([t, both(0), b, both(0)], cell)}>\n${linked ? `<a href="${href}" style="display:block">${p.html}</a>` : p.html}\n</td></tr></table>`,
      first: p.t,
      last: p.t,
      top: { parts: [part('padding', t, cell)] },
      bottom: { parts: [part('padding', b, cell)] },
    };
  }

  /** A row of pictures with gaps across. */
  function gallery(c) {
    const n = r.int(3, 4);
    const gut = r.pick([6, 10, 12]);
    const w = Math.min(60, Math.floor((Math.min(c.w, room(c)) - gut * (n + 1)) / n));
    const way = r.pick(['cell', 'padding', 'spacing']);
    const cells = [];
    const pics = [];
    for (let i = 0; i < n; i++) {
      const p = image(c, w, 40, {});
      const mark = at();
      pics.push({ ...p, mark });
      if (i && way === 'cell') cells.push(`<td data-m="g${mark}" width="${gut}" style="width:${gut}px;font-size:0;line-height:0">&nbsp;</td>`);
      cells.push(`<td data-m="${mark}"${i < n - 1 && way === 'padding' ? ` style="padding-right:${gut}px"` : ''}>\n${p.html}\n</td>`);
      if (i) gaps.push({ from: pics[i - 1].t, to: p.t, axis: 'x', px: both(gut), parts: way === 'padding' ? [part('padding', both(gut), pics[i - 1].mark)] : way === 'cell' ? [part('spacer', both(gut), `g${mark}`)] : [] });
    }
    const spaced = way === 'spacing';
    const html = `<table role="presentation" cellpadding="0" cellspacing="${spaced ? gut : 0}" border="0"${spaced ? ' style="border-collapse:separate"' : ''}><tr>\n${cells.join('\n')}\n</tr></table>`;
    const edge = spaced ? { parts: [part('room', both(gut), '')] } : nothing;
    return { html, first: pics[0].t, last: pics[0].t, top: edge, bottom: edge };
  }

  /** Columns side by side that stand under each other on a phone, or stay. */
  function columns(c) {
    const n = c.w >= 440 ? r.int(2, 3) : 2;
    const stacks = r.maybe(0.6);
    const gut = r.pick([12, 20]);
    const w = Math.floor((c.w - gut * (n - 1)) / n);
    const way = stacks ? r.pick(['cell', 'inline']) : 'cell';
    const under = r.pick([10, 16]);
    const cols = [];
    const html = [];
    for (let i = 0; i < n; i++) {
      const cell = at();
      const inner = { l: [c.l[0] + i * (w + gut), stacks ? c.l[1] : null], r: [c.r[0] + (c.w - i * (w + gut) - w), stacks ? c.r[1] : null], w, bg: c.bg, loose: true };
      // The first is the tallest: what comes after the row is under it.
      const made = Array.from({ length: i ? 1 : 3 }, (_, k) => {
        const e = text(inner, { size: 14, margin: `0 0 ${k < (i ? 0 : 2) ? 8 : 0}px` });
        return e;
      });
      if (!i) made.slice(1).forEach((e, k) => gaps.push({ from: made[k].t, to: e.t, px: both(8), parts: [part('margin', both(8), made[k].mark)] }));
      cols.push({ made, cell });
      if (stacks) phone.push(`.s${cell} { display: block !important; width: 100% !important; max-width: 100% !important; box-sizing: border-box !important;${i ? ` padding-top: ${under}px !important;` : ''} }`);
      const body = made.map((e) => e.html).join('\n');
      if (way === 'inline') html.push(`${i ? `<!--[if mso]></td><td width="${gut}"></td><td width="${w}" valign="top"><![endif]-->` : ''}<div data-m="${cell}" class="s${cell}" style="display:inline-block;width:${w}px;vertical-align:top;font-size:16px;${i ? `margin-left:${gut}px;` : ''}">\n${body}\n</div>`);
      else {
        if (i) html.push(`<td class="g${cell}" width="${gut}" style="width:${gut}px;font-size:0;line-height:0">&nbsp;</td>`);
        if (i && stacks) phone.push(`.g${cell} { display: none !important; }`);
        html.push(`<td data-m="${cell}" class="s${cell}" width="${w}" valign="top" style="width:${w}px">\n${body}\n</td>`);
      }
      if (i && way === 'inline' && stacks) phone.push(`.s${cell} { margin-left: 0 !important; }`);
      if (i && stacks) {
        const above = cols[i - 1].made.at(-1).t;
        gaps.push({ from: above, to: made[0].t, px: [null, under], parts: [part('padding', [null, under], cell)] });
      }
    }
    const code = way === 'inline' ? `<table ${TABLE} width="100%"><tr><td style="font-size:0;text-align:left"><!--[if mso]><table><tr><td width="${w}" valign="top"><![endif]-->${html.join('')}<!--[if mso]></td></tr></table><![endif]--></td></tr></table>` : `<table ${TABLE} width="100%"><tr>\n${html.join('\n')}\n</tr></table>`;
    const end = cols.at(-1).made.at(-1).t;
    return { html: code, first: cols[0].made[0].t, last: [cols[0].made.at(-1).t, stacks ? end : cols[0].made.at(-1).t], top: nothing, bottom: nothing };
  }

  /** A box with things in it, inside wrappers that only hold it. */
  function card(c, depth) {
    const mark = at();
    const p = [pad([12, 16, 24]), pad([12, 16, 24]), pad([12, 16, 24]), pad([12, 16, 24])];
    const bw = r.pick([0, 0, 1, 2]);
    const bg = r.pick(PALE.filter((x) => x !== c.bg));
    const line = '#8899AA';
    const corners = r.pick([0, 8, 12, 16]);
    const each = corners && r.maybe(0.25);
    const shadow = r.maybe(0.2);
    const wraps = Array.from({ length: r.int(0, 4) }, () => ({ mark: at(), t: r.pick([0, 0, 4]), s: r.pick([0, 0, 4]), way: r.pick(['table', 'div']) }));
    const sum = wraps.reduce((n, w) => n + w.s, 0);
    const inner = { l: c.l.map((v, i) => v + sum + bw + p[3][i]), r: c.r.map((v, i) => v + sum + bw + p[1][i]), w: c.w - 2 * sum - 2 * bw - p[1][0] - p[3][0], bg };
    const box = thing('box', '', mark, {
      background: bg,
      corners: each ? `${corners} ${corners} 0 0` : corners,
      border: bw ? `${bw} solid ${line}` : 'none',
      'edge-left': c.l.map((v) => v + sum),
      'edge-right': c.r.map((v) => v + sum),
      width: [c.w - 2 * sum, null],
      shadow: shadow ? undefined : 'none',
    });
    const body = blocks(inner, r.int(1, 3), depth + 1);
    let html = `<table ${TABLE} width="100%" style="border-collapse:separate"><tr><td ${padded(p, mark, `background:${written(r, bg)};${bw ? `border:${bw}px solid ${line};` : ''}${corners ? `border-radius:${each ? `${corners}px ${corners}px 0 0` : `${corners}px`};` : ''}${shadow ? 'box-shadow:0 2px 6px rgba(0,0,0,0.2);' : ''}`)}>\n${body.html}\n</td></tr></table>`;
    for (const w of [...wraps].reverse()) html = w.way === 'div' ? `<div data-m="${w.mark}" style="padding:${w.t}px ${w.s}px">\n${html}\n</div>` : `<table ${TABLE} width="100%"><tbody><tr><td data-m="${w.mark}" style="padding:${w.t}px ${w.s}px">\n${html}\n</td></tr></tbody></table>`;
    const ring = wraps.map((w) => part('padding', both(w.t), w.mark));
    if (body.first) gaps.push({ from: box, to: body.first, side: 'top', px: total([part('', p[0], ''), ...body.top.parts]), parts: [part('padding', p[0], mark), ...body.top.parts] });
    return { html, first: box, last: box, top: { parts: ring }, bottom: { parts: [...ring].reverse() } };
  }

  /** A table of figures: cells by rows, a column of pictures or a cell over two rows. */
  function figures(c) {
    const rows = r.int(3, 6);
    const cols = c.w > 400 ? 3 : 2;
    const [py, px] = [r.pick([6, 8, 10]), 8];
    const zebra = r.pick(['#EEF2F7', '#FDF2E9']);
    const out = [];
    let above = null;
    let first;
    for (let i = 0; i < rows; i++) {
      const striped = i % 2 === 1;
      const row = at();
      const bg = striped ? zebra : c.bg;
      if (striped) thing('box', '', row, { background: zebra, 'edge-left': c.l, 'edge-right': c.r, corners: 0 });
      const cells = Array.from({ length: cols }, (_, k) => {
        const mark = at();
        const name = tag('x');
        const t = thing('text', name, mark, { 'font-size': 13, 'line-height': 18, color: '#22313F', background: bg, 'font-weight': k ? 400 : 700 }, { lines: 1 });
        return { t, mark, html: `<t${k ? 'd' : 'h'} data-m="${mark}" align="left" style="padding:${py}px ${px}px;font-size:13px;line-height:18px;color:#22313F;font-weight:${k ? 'normal' : 'bold'}">${name}</t${k ? 'd' : 'h'}>` };
      });
      if (above) gaps.push({ from: above.t, to: cells[0].t, px: both(2 * py), parts: [part('padding', both(py), above.mark), part('padding', both(py), cells[0].mark)] });
      first ??= cells[0];
      above = cells[0];
      out.push(`<tr data-m="${row}"${striped ? ` bgcolor="${zebra}"` : ''}>\n${cells.map((x) => x.html).join('\n')}\n</tr>`);
    }
    return { html: `<table cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed">\n${out.join('\n')}\n</table>`, first: first.t, last: rows % 2 ? above.t : things.filter((t) => t.kind === 'box').at(-1), top: { parts: [part('padding', both(py), first.mark)] }, bottom: rows % 2 ? { parts: [part('padding', both(py), above.mark)] } : nothing };
  }

  /** A list with icons: the picture is in the middle beside two lines of text. */
  function icons(c) {
    const n = r.int(2, 4);
    const rowGap = r.pick([8, 14]);
    const rows = [];
    const all = [];
    for (let i = 0; i < n; i++) {
      const p = image(c, 24, 24, { corners: 12 });
      const inner = { l: c.l.map((v) => v + 24 + 12), r: c.r, w: c.w - 36, bg: c.bg };
      const a = text(inner, { size: 16, tagNames: ['div'] });
      const b = text(inner, { size: 13, tagNames: ['div'], margin: '4px 0 0' });
      const cell = at();
      gaps.push({ from: a.t, to: b.t, px: both(4), parts: [part('margin', both(4), b.mark)] });
      if (i) gaps.push({ from: all.at(-1).b.t, to: a.t, px: both(rowGap), parts: [part('padding', both(rowGap), all.at(-1).cell)] });
      all.push({ a, b, cell });
      rows.push(`<tr><td width="24" valign="middle" style="width:24px;padding-bottom:${i < n - 1 ? rowGap : 0}px">\n${p.html}\n</td><td width="12" style="width:12px;font-size:0">&nbsp;</td><td data-m="${cell}" valign="top" style="padding-bottom:${i < n - 1 ? rowGap : 0}px">\n${a.html}\n${b.html}\n</td></tr>`);
    }
    return { html: `<table ${TABLE} width="100%">\n${rows.join('\n')}\n</table>`, first: all[0].a.t, last: all.at(-1).b.t, top: nothing, bottom: nothing };
  }

  /** What is in the code and is not seen, or only by some. */
  function hidden() {
    const ways = [
      (n) => `<div style="display:none">${n}</div>`,
      (n) => `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all"><table><tr><td style="background:#ff0000;padding:20px"><a href="https://example.com" style="background:#00f;padding:9px 20px;display:inline-block">${n}</a></td></tr></table></div>`,
      (n) => `<div style="max-height:0;height:0;overflow:hidden;font-size:16px">${n}</div>`,
      (n) => `<!--[if mso]><table><tr><td style="padding:30px">${n}</td></tr></table><![endif]-->`,
      (n) => `<!-- ${n} -->`,
      (n) => `<div style="font-size:0;line-height:0;height:0">${n}</div>`,
    ];
    const name = title(1);
    absent.push({ name, at: [true, true] });
    return { html: r.pick(ways)(name), top: nothing };
  }
  /** Seen only on a desktop or only on a phone. */
  function only(c) {
    const onPhone = r.maybe(0.5);
    const cls = at();
    const e = text(c, { tagNames: ['div'] });
    e.t.only = onPhone ? 1 : 0;
    absent.push({ name: e.t.name, at: [onPhone, !onPhone] });
    if (onPhone) {
      css.push(`.o${cls} { display: none; }`);
      phone.push(`.o${cls} { display: block !important; }`);
    } else phone.push(`.o${cls} { display: none !important; }`);
    return { html: `<div class="o${cls}">\n${e.html}\n</div>`, skip: true, top: nothing };
  }

  /** Rows out of the data, a condition in each, and a branch that is not taken. */
  function loop(c) {
    const list = tag('rows');
    const n = r.int(2, 6);
    const gap = r.pick([6, 12]);
    data[list] = Array.from({ length: n }, () => ({ name: title(1), hot: r.maybe(0.4), price: r.int(10, 900) }));
    const [mark, mark2] = [at(), at()];
    const no = title(1);
    absent.push({ name: no, at: [true, true] });
    const rows = data[list].map((q, i) => thing('text', `${i + 1}. ${q.name} for $${q.price}`, q.hot ? mark2 : mark, { 'font-size': q.hot ? 18 : 15, 'line-height': 24, color: q.hot ? '#9B1C1C' : '#333333', background: c.bg, 'edge-left': c.l }, { lines: 1, row: true }));
    rows.slice(1).forEach((t, i) => gaps.push({ from: rows[i], to: t, px: both(gap), parts: [] }));
    const html = `<table ${TABLE} width="100%">
#foreach($q in $${list})
<tr><td style="padding-bottom:#if($foreach.hasNext)${gap}#{else}0#{end}px">
#if($q.hot)
<div data-m="${mark2}" style="font-size:18px;line-height:24px;color:#9B1C1C">$foreach.count. $q.name for \${esc.d}$q.price</div>
#elseif($q.price < 0)
<div>${no}</div>
#else
<div data-m="${mark}" style="font-size:15px;line-height:24px;color:#333333">$foreach.count. $q.name for \${esc.d}$q.price</div>
#end
</td></tr>
#end
</table>`;
    return { html, first: rows[0], last: rows.at(-1), top: nothing, bottom: nothing };
  }

  /** Less usual ways: see-through colours, lists, lines of their own, words in capitals, other scripts. */
  function special(c) {
    const mark = at();
    const mix = (hex, on, a) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * a + parseInt(on.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    const base = 'margin:0;font-size:16px;line-height:24px;';
    const known = { 'font-size': 16, 'line-height': 24, 'edge-left': c.l, 'edge-right': c.r, background: c.bg };
    const one = (name, html, props, more) => {
      const t = thing('text', name, mark, { ...known, color: '#333333', ...props }, more);
      return { html, first: t, last: t, top: nothing, bottom: nothing };
    };
    const name = title(1);
    const ways = {
      'see-through colour': () => one(name, `<p data-m="${mark}" style="${base}color:rgba(16,32,48,0.6)">${name}</p>`, { color: mix('#102030', c.bg, 0.6) }),
      opacity: () => one(name, `<div style="opacity:0.5"><p data-m="${mark}" style="${base}color:#333333">${name}</p></div>`, { color: mix('#333333', c.bg, 0.5) }),
      capitals: () => one(name, `<p data-m="${mark}" style="${base}color:#333333;text-transform:uppercase;letter-spacing:2px">${name}</p>`, { 'text-transform': 'uppercase', 'letter-spacing': 2 }),
      'two lines': () => {
        const w = tag('w');
        return one(`${name} ${w}`, `<p data-m="${mark}" style="${base}color:#333333">${name}<br>${w}</p>`, { height: 48, lines: 2 });
      },
      scripts: () => one(`Größe 価格 السعر 🎉 ${name}`, `<p data-m="${mark}" style="${base}color:#333333;text-align:center">Gr&ouml;&szlig;e &#20385;格 السعر 🎉 ${name}</p>`, { 'text-align': 'center' }),
      'behind a picture': () => {
        const own = c.bg === '#EAF4FF' ? '#FFF7E6' : '#EAF4FF';
        const box = at();
        const b = thing('box', '', box, { background: own, 'edge-left': c.l, 'edge-right': c.r, height: 64 });
        thing('text', name, mark, { 'font-size': 16, color: '#333333', contrast: undefined });
        return { html: `<table ${TABLE} width="100%"><tr><td data-m="${box}" background="pic1.gif" bgcolor="${own}" style="background:${own} url(pic1.gif);padding:20px">\n<p data-m="${mark}" style="${base}color:#333333">${name}</p>\n</td></tr></table>`, first: b, last: b, top: nothing, bottom: nothing };
      },
      quote: () => {
        const box = at();
        const b = thing('box', '', box, { border: 'left 4 solid #0A6640', background: 'none', 'edge-left': c.l, 'edge-right': c.r, height: 44 });
        const t = thing('text', name, mark, { ...known, color: '#333333', 'edge-left': c.l.map((v) => v + 20) });
        gaps.push({ from: b, to: t, side: 'left', px: both(16), parts: [] });
        return { html: `<blockquote data-m="${box}" style="margin:0;border-left:4px solid #0A6640;padding:10px 0 10px 16px">\n<p data-m="${mark}" style="${base}color:#333333">${name}</p>\n</blockquote>`, first: b, last: b, top: nothing, bottom: nothing };
      },
      list: () => {
        const items = [0, 1, 2].map((i) => {
          const m = at();
          const n = title(1);
          return { m, t: thing('text', n, m, { ...known, color: '#333333', 'edge-left': c.l.map((v) => v + 24) }), html: `<li data-m="${m}" style="margin:0 0 ${i < 2 ? 6 : 0}px;font-size:16px;line-height:24px;color:#333333">${n}</li>` };
        });
        items.slice(1).forEach((q, i) => gaps.push({ from: items[i].t, to: q.t, px: both(6), parts: [part('margin', both(6), items[i].m)] }));
        return { html: `<ul style="margin:0;padding:0 0 0 24px">\n${items.map((q) => q.html).join('\n')}\n</ul>`, first: items[0].t, last: items[2].t, top: nothing, bottom: nothing };
      },
      'right to left': () => {
        const [m1, m2, n2] = [mark, at(), title(1)];
        const half = c.w / 2;
        const right = thing('text', name, m1, { 'font-size': 16, color: '#333333', 'edge-right': [c.r[0], null] });
        thing('text', n2, m2, { 'font-size': 16, color: '#333333', 'edge-left': [c.l[0], null] });
        return { html: `<table ${TABLE} width="100%" dir="rtl"><tr><td width="${half}" valign="top" dir="ltr">\n<p data-m="${m1}" style="${base}color:#333333">${name}</p>\n</td><td width="${half}" valign="top" dir="ltr">\n<p data-m="${m2}" style="${base}color:#333333">${n2}</p>\n</td></tr></table>`, first: right, last: right, top: nothing, bottom: nothing };
      },
    };
    const way = r.pick(Object.keys(ways).filter((w) => c.w > 300 || !/scripts|right/.test(w)));
    return ways[way]();
  }

  const total = (parts) => [0, 1].map((i) => parts.reduce((n, p) => n + (p.px[i] ?? 0), 0));

  /** Blocks under each other, each in a row of its own so that no margins meet across them. */
  function blocks(c, n, depth) {
    const out = [];
    let first;
    let last = null;
    let between = [];
    let top;
    const narrow = c.w < 220;
    for (let i = 0; i < n; i++) {
      const kinds = [stack, stack, button, picture];
      if (!narrow) kinds.push(gallery, icons, rule, figures);
      if (!narrow && c.l[1] !== null) kinds.push(special, special);
      if (c.w > 330) kinds.push(columns);
      if (depth < 3 && c.w > 260 && room(c) > 240) kinds.push(card, card);
      if (i) kinds.push(space, space, hidden);
      if (i && !depth) kinds.push(only);
      if (velocity && !narrow) kinds.push(loop, loop);
      const b = r.pick(kinds)(c, depth);
      out.push(`<tr><td>\n${b.html}\n</td></tr>`);
      if (b.skip) {
        // Stands there in one width only: what is around it is not asked about.
        last = null;
        between = null;
        continue;
      }
      if (!b.first) {
        between?.push(...b.top.parts);
        continue;
      }
      if (!first) {
        first = b.first;
        top = { parts: [...(between ?? []), ...b.top.parts] };
      } else if (last && between) {
        const parts = [...between, ...b.top.parts];
        const px = total(parts);
        const lasts = Array.isArray(last) ? last : both(last);
        if (lasts[0] === lasts[1]) gaps.push({ from: lasts[0], to: b.first, px, parts });
        else lasts.forEach((l, k) => gaps.push({ from: l, to: b.first, px: px.map((v, q) => (q === k ? v : null)), parts }));
      }
      last = b.last;
      between = [...b.bottom.parts];
    }
    return { html: `<table ${TABLE} width="100%">\n${out.join('\n')}\n</table>`, first, top: top ?? nothing };
  }

  const rows = [];
  for (let i = 0; i < sections; i++) {
    const mark = at();
    const p = [pad([16, 24, 40]), pad([16, 24, 32]), pad([16, 24, 40]), pad([16, 24, 32])];
    const bg = r.maybe(0.3) ? r.pick(PALE.slice(1)) : '#FFFFFF';
    if (bg !== '#FFFFFF') thing('box', '', mark, { background: bg, 'edge-left': 0, 'edge-right': 0, width: [640, null], corners: 0 });
    const c = { l: p[3], r: p[1], w: 640 - p[1][0] - p[3][0], bg };
    rows.push(`<tr><td ${padded(p, mark, `background-color:${written(r, bg)};`)}>\n${blocks(c, r.int(1, 4), 0).html}\n</td></tr>`);
  }
  const unseen = title(2);
  absent.push({ name: unseen, at: [true, true] });
  const source = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Benchmark ${seed}</title>
<style>
${css.join('\n')}
</style>
<style>
@media only screen and (max-width: 480px) {
${fixed ? '' : `.main { width: 100% !important; }\n${phone.join('\n')}`}
}
</style>
</head>
<body style="margin:0;padding:0;background:#DDE3EA;font-family:Arial,sans-serif;font-size:16px">
<div style="display:none;max-height:0;overflow:hidden">${unseen} &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table ${TABLE} width="100%" bgcolor="#DDE3EA"><tr><td align="center">
<table data-m="main" ${TABLE} class="main" width="640" bgcolor="#FFFFFF" style="width:640px">
${rows.join('\n')}
</table>
</td></tr></table>
</body>
</html>
`;
  thing('box', '', 'main', { background: '#FFFFFF', corners: 0, 'edge-left': 0, 'edge-right': 0 });
  const text_ = velocity ? `#set($esc = {"d": "$"})\n${source}` : source;
  return { source: text_, data: velocity ? data : null, things, gaps, absent, lineOf: lineFinder(text_), pictures: PICTURES, cssSize: css.join('\n').length + phone.join('\n').length + 120 };
}

/** The line something stands on. */
export function lineFinder(source) {
  const lines = new Map();
  source.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/data-m="([^"]+)"/g)) lines.set(m[1], i + 1);
    if (/^[^<]*\{/.test(l)) lines.set(l.slice(0, l.indexOf('{') + 1).trim(), i + 1);
  });
  return (mark) => lines.get(mark) ?? null;
}
