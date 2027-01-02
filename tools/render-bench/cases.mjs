/**
 * The emails of the benchmark, each with what has to be true of it, worked out
 * from what the author wrote (560px of room: the email's 600 less 20 at each
 * side) and never from what the compiler makes of it.
 *
 * `see(s)`: `s` is one drawing (see `sheet.mjs`). `s.phone`: it stacks there.
 * `data`: one set of values for each state. `canvas: false`: the canvas shows
 * every branch at once, so there is nothing to compare it with. `says`: what the compiler should warn of.
 * `known`: a limit that was accepted, and why: shown, not counted. `unsure`: the same for one drawing.
 */
const pic = (name, w, h, more = '') => `<img src="{{pics}}/${name}-${w}x${h}.png" width="${w}" height="${h}" alt="${name} picture" ${more}>`;
const p = (t, more = '') => `<p${more}>${t}</p>`;
const col = (t, more = '') => `<col${more}>${p(t)}</col>`;
const NAMES = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
const some = (n) => NAMES.slice(0, n);

const CSS = `
.page { background-color: #f4f4f4; margin: 0; font-family: Arial, sans-serif; }
.sheet { background-color: #ffffff; padding: 20px; }
.card { background-color: #e6f0ec; padding: 12px; }
p { margin: 0 0 18px; font-size: 16px; line-height: 24px; color: #222222; }
h2 { margin: 30px 0; font-size: 22px; line-height: 28px; color: #222222; }
.flat p, .flat h2 { margin: 0; }
.btn { background-color: #1a5f4a; color: #ffffff; padding: 12px 24px; border-radius: 6px; font-size: 16px; line-height: 20px; }
`;
const DARK = `
@media (prefers-color-scheme: dark) {
  .page { background-color: #101412; }
  .sheet { background-color: #1c2320; }
  .card { background-color: #2b3a34; }
  p, h2 { color: #eef3f1; }
  .btn { background-color: #a7d7c5; color: #10201a; }
}`;

/** A whole email around the case. “Top” and “End”, in boxes like its own, are what its place is measured by. */
export const emailOf = (c, pics) => `<head>
<title>Bench</title>
<style>${CSS}${c.dark ? DARK : ''}${c.css || ''}</style>
</head>
<body class="page" width="600" stack-at="480px" ${c.body || 'lang="en"'}>
<box class="sheet flat">
<p>Top</p>
</box>
<box class="sheet${c.margins ? '' : ' flat'}"${c.box ? ` ${c.box}` : ''}>
${c.html}
</box>
<box class="sheet flat">
<p>End</p>
</box>
</body>
`.replaceAll('{{pics}}', pics);

const list = [];
const add = (group, name, c) => list.push({ group, name, data: [{}], ...c });

/* ---------- <box gap> ---------- */

const gap = (name, html, c) => add('box gap', name, { html, margins: true, box: 'gap="16px"', ...c });
gap('only the gap between blocks, none at the edges', `<h2>One</h2>\n${p('Two')}\n<btn class="btn" href="https://example.com">Three</btn>\n<box class="card">${p('Four', ' style="margin:0"')}</box>\n${p('Five')}`, {
  see: (s) => s.pile([s.text('One'), s.text('Two'), s.painted('Three'), s.painted('Four'), s.text('Five')], { gap: 16, edges: true }),
});
gap('first and last in a condition', `#if($a)\n${p('One')}\n#end\n${p('Two')}\n${p('Three')}\n#if($b)\n${p('Four')}\n#end`, {
  data: [{ a: true, b: true }, { a: false, b: true }, { a: true, b: false }, { a: false, b: false }],
  see: (s) => s.pile([s.data.a && s.text('One'), s.text('Two'), s.text('Three'), s.data.b && s.text('Four')], { gap: 16, edges: true }),
});
gap('two conditions before the first that is always there', `#if($a)\n${p('One')}\n#end\n#if($b)\n${p('Two')}\n#end\n${p('Three')}`, {
  data: [{ a: true, b: true }, { a: false, b: true }, { a: true, b: false }, { a: false, b: false }],
  see: (s) => s.pile([s.data.a && s.text('One'), s.data.b && s.text('Two'), s.text('Three')], { gap: 16, edges: true }),
});
gap('nothing that is always there', `#if($a)\n${p('One')}\n#end\n#if($b)\n${p('Two')}\n#end`, {
  data: [{ a: true, b: true }, { a: true, b: false }, { a: false, b: true }],
  see: (s) => s.pile([s.data.a && s.text('One'), s.data.b && s.text('Two')], { gap: 16, edges: true }),
});
gap('either of two', `#if($a)\n${p('One')}\n#else\n${p('Two')}\n${p('Three')}\n#end`, {
  canvas: false,
  data: [{ a: true }, { a: false }],
  see: (s) => s.pile(s.data.a ? [s.text('One')] : [s.text('Two'), s.text('Three')], { gap: 16, edges: true }),
});
gap('first hidden on phones, last on desktop', `${p('One', ' hide-on="mobile"')}\n${p('Two')}\n${p('Three', ' hide-on="desktop"')}`, {
  see: (s) => s.pile([!s.phone && s.text('One'), s.text('Two'), s.phone && s.text('Three')], { gap: 16, edges: true }),
});
gap('first hidden on desktop, last on phones', `${p('One', ' hide-on="desktop"')}\n${p('Two')}\n${pic('Van', 90, 60, 'hide-on="mobile"')}`, {
  see: (s) => s.pile([s.phone && s.text('One'), s.text('Two'), !s.phone && s.picture('Van')], { gap: 16, edges: true }),
});
gap('a list from a loop after a title', `${p('Title')}\n#foreach($x in $items)\n${p('Item $x')}\n#end`, {
  canvas: false,
  data: [{ items: [1, 2, 3] }, { items: [] }],
  see: (s) => s.pile([s.text('Title'), ...s.data.items.map((x) => s.text(`Item ${x}`))], { gap: 16, edges: true }),
});
gap('only a loop', `#foreach($x in $items)\n${p('Item $x')}\n#end`, {
  canvas: false,
  data: [{ items: [1, 2, 3] }],
  see: (s) => s.pile(s.data.items.map((x) => s.text(`Item ${x}`)), { gap: 16, edges: true }),
});

/* ---------- <row> ---------- */

/** Beside each other from edge to edge, or under each other at full width. */
const columns = (names, g, { order = names, fluid = false, known } = {}) => (s) => {
  if (s.phone) return s.pile(order.map((n) => s.text(n)), { gap: g, edges: true, full: true });
  if (fluid && s.wraps) return s.wrapped(order.map((n) => s.text(n)), { gap: g });
  s.line(names.map((n) => s.text(n)), { gap: g, edges: true, equal: true, known });
};
const GAP_SHARE = 'In a window narrower than the email the gap is a larger part of it: the first column, which has none, is a few px wider.';
for (const fluid of [false, true]) {
  const kind = fluid ? 'row fluid' : 'row';
  const more = fluid ? ' fluid' : '';
  for (const [n, g] of [[2, 0], [2, 16], [3, 0], [3, 12], [4, 8]])
    add(kind, `${n} columns${g ? `, ${g}px between` : ''}`, { html: `<row gap="${g}px"${more}>${some(n).map((t) => col(t)).join('')}</row>`, see: columns(some(n), g, { fluid, known: g ? GAP_SHARE : undefined }) });
  add(kind, 'stack-reverse, 2 columns', { html: `<row gap="16px" stack-reverse${more}>${col('One')}${col('Two')}</row>`, see: columns(['One', 'Two'], 16, { order: ['Two', 'One'], fluid, known: GAP_SHARE }) });
  add(kind, 'stack-reverse, 3 columns', { html: `<row stack-reverse${more}>${some(3).map((t) => col(t)).join('')}</row>`, see: columns(some(3), 0, { order: ['Three', 'Two', 'One'], fluid }) });
  add(kind, 'stack-reverse with a condition', {
    html: `<row stack-reverse gap="10px"${more}>${col('One')}\n#if($a)\n${col('Two')}\n#end\n${col('Three')}</row>`,
    data: [{ a: true }, { a: false }],
    see(s) {
      const names = s.data.a ? some(3) : ['One', 'Three'];
      // How wide the rest gets without it is another question.
      if (s.phone) s.pile([...names].reverse().map((n) => s.text(n)), { gap: 10, edges: true, full: true });
      else if (fluid && s.wraps) s.wrapped([...names].reverse().map((n) => s.text(n)), { gap: 10 });
      else s.line(names.map((n) => s.text(n)), { gap: 10, edges: !fluid || s.data.a, equal: false });
    },
  });
  add(kind, 'right to left', {
    body: 'lang="ar" dir="rtl"',
    html: `<row gap="16px"${more}>${col('One')}${col('Two')}</row>`,
    see(s) {
      if (s.phone) s.pile([s.text('One'), s.text('Two')], { gap: 16, edges: true, full: true });
      else if (fluid && s.wraps) s.wrapped([s.text('One'), s.text('Two')], { gap: 16, from: 'right' });
      else s.line([s.text('Two'), s.text('One')], { gap: 16, edges: true, equal: true, known: GAP_SHARE });
    },
  });
  add(kind, 'a column with its own colour and padding', {
    html: `<row gap="16px"${more}><col class="card">${p('One')}</col><col>${p('Two')}</col></row>`,
    see(s) {
      const [card, two] = [s.painted('One'), s.text('Two')];
      s.near('12px of padding in it', s.text('One').x - card.x, 12);
      s.near('and its colour no taller than that', card.h, 48, 2);
      if (s.phone) s.fills(card);
      if (s.phone || (fluid && s.wraps)) s.near('16px under its colour', two.y - card.bottom, 16);
      else s.near('16px beside its colour', two.x - card.right, 16);
    },
  });
  add(kind, 'two columns with a colour', {
    html: `<row gap="16px"${more}><col class="card" width="50%">${p('One')}</col><col class="card" width="50%">${p('Two')}</col></row>`,
    see(s) {
      const [one, two] = [s.painted('One'), s.painted('Two')];
      if (s.phone || (fluid && s.wraps)) s.near('16px between their colours', two.y - one.bottom, 16);
      else s.near('16px between their colours', two.x - one.right, 16);
    },
  });
  add(kind, 'columns of one width whatever is in them', {
    html: `<row${more}>${col('One')}${col('Two')}${col('Three has so much more to say than the others that it would take their room')}</row>`,
    see(s) {
      if (!s.phone && !(fluid && s.wraps)) s.line([s.text('One'), s.text('Two'), s.text('Three has so much more to say than the others that it would take their room')], { gap: 0, edges: true, equal: true });
    },
  });
}
add('row', 'a column of 60px and the rest', {
  html: `<row gap="16px"><col width="60px">${pic('Van', 60, 60)}</col><col>${p('One')}</col></row>`,
  see(s) {
    const [van, one] = [s.picture('Van'), s.text('One')];
    s.near('picture 60 wide', van.w, 60);
    if (s.phone) return s.pile([van, one], { gap: 16, edges: true });
    s.near('16px between', one.x - (van.x + van.w), 16);
    s.near('the text takes the rest', one.w, s.room - 76);
  },
});
add('row', 'a column of 60px and two that share the rest', {
  html: `<row gap="16px"><col width="60px">${pic('Van', 60, 60)}</col>${col('One')}${col('Two and a good deal more than the other one has to say')}</row>`,
  see(s) {
    const [van, one, two] = [s.picture('Van'), s.text('One'), s.text('Two and a good deal more than the other one has to say')];
    if (s.phone) return s.pile([van, one, two], { gap: 16, edges: true });
    s.line([one, two], { gap: 16, equal: true });
    s.near('ends at the right edge', two.right, s.right);
  },
});
add('row', 'a px column with a colour and padding of its own', {
  html: `<row gap="16px"><col>${p('One')}</col><col class="card" width="120px">${p('Two')}</col></row>`,
  see(s) {
    const two = s.painted('Two');
    if (s.phone) return s.near('16px between', two.y - s.text('One').bottom, 16);
    s.near('120px and its padding', two.w, 144);
    s.near('16px beside its colour', two.x - s.text('One').right, 16);
  },
});
add('row', 'coloured columns, the first hidden on phones', {
  html: `<row gap="16px"><col class="card" hide-on="mobile">${p('One')}</col><col class="card">${p('Two')}</col></row>`,
  see(s) {
    const two = s.painted('Two');
    if (!s.phone) return s.line([s.painted('One'), two], { gap: 16, edges: true, equal: true });
    s.fills(two);
    s.near('nothing over above it', two.y - s.text('Top').bottom, 40);
  },
});
add('row', 'coloured columns under each other on desktop', {
  html: `<row gap="16px" stack-on="desktop"><col class="card">${p('One')}</col><col class="card">${p('Two')}</col></row>`,
  see(s) {
    // (A webmail's window is wider than the email in it.)
    if (s.kind === 'inbox' ? !s.phone : s.width > 991) s.near('16px between their colours', s.painted('Two').y - s.painted('One').bottom, 16);
    else s.line([s.painted('One'), s.painted('Two')], { gap: 16, edges: true, equal: true });
  },
});
add('row', 'no-stack', {
  html: `<row gap="16px" no-stack><col width="50%">${p('One')}</col><col width="50%">${p('Two')}</col></row>`,
  see: (s) => s.line([s.text('One'), s.text('Two')], { gap: 16, edges: true, equal: true, known: GAP_SHARE }),
});
add('row', 'a column hidden on phones', {
  html: `<row gap="16px">${col('One')}${col('Two', ' hide-on="mobile"')}</row>`,
  see: (s) => (s.phone ? s.pile([s.text('One')], { gap: 0, edges: true, full: true }) : s.line([s.text('One'), s.text('Two')], { gap: 16, edges: true })),
});
add('row', 'the first column hidden on phones', {
  html: `<row gap="16px">${col('One', ' hide-on="mobile"')}${col('Two')}</row>`,
  see: (s) => (s.phone ? s.pile([s.text('Two')], { gap: 0, edges: true, full: true }) : s.line([s.text('One'), s.text('Two')], { gap: 16, edges: true })),
});

/* ---------- <grid> ---------- */

const grid = (name, n, { cols, phone, gap: g = 0, rowGap = g, rtl = false, cell = (t) => p(t), attrs = '', get = 'text' }) =>
  add('grid', name, {
    ...(rtl ? { body: 'lang="ar" dir="rtl"' } : {}),
    html: `<grid cols="${cols}"${phone ? ` mobile-cols="${phone}"` : ''} gap="${g}px" row-gap="${rowGap}px"${attrs}>\n${some(n).map(cell).join('\n')}\n</grid>`,
    see(s) {
      const cells = some(n).map((t) => s[get](t));
      // On desktop a grid has the gap of a row: the same share is off.
      s.cells(cells, { cols: s.phone ? phone || 1 : cols, gap: g, rowGap: s.phone && !phone ? g : rowGap, rtl, known: s.phone || !g ? undefined : GAP_SHARE });
    },
  });
grid('4 cells, 4 a row, 2 on phones', 4, { cols: 4, phone: 2, gap: 16, rowGap: 20 });
grid('8 cells, 4 a row, 2 on phones', 8, { cols: 4, phone: 2, gap: 12 });
grid('5 cells, 3 a row, 2 on phones', 5, { cols: 3, phone: 2, gap: 16, rowGap: 24 });
grid('6 cells, 2 a row, 3 on phones stays 2', 6, { cols: 2, phone: 2, gap: 10 });
grid('7 cells, 4 a row, 3 on phones', 7, { cols: 4, phone: 3, gap: 7, rowGap: 9 });
grid('no gap, 6 cells, 3 a row, 2 on phones', 6, { cols: 3, phone: 2 });
grid('right to left, 5 cells, 3 a row, 2 on phones', 5, { cols: 3, phone: 2, gap: 16, rtl: true });
grid('4 cells, 2 a row, one on phones', 4, { cols: 2, gap: 16 });
add('grid', 'cells of other heights don’t catch on each other', {
  html: `<grid cols="4" mobile-cols="2" gap="16px">\n<box>${p('One')}${p('more')}${p('and more')}</box>\n${p('Two')}\n${p('Three')}\n${p('Four')}\n</grid>`,
  see(s) {
    if (!s.phone) return;
    s.near('Three starts a new line at the edge', s.text('Three').x, s.left);
    s.near('Four is beside Three', s.text('Four').y, s.text('Three').y);
    s.near('the line is under the tallest', s.text('Three').y - s.text('and more').bottom, 16);
  },
});
add('grid', 'pictures with full-at fill their cells on phones', {
  html: `<grid cols="4" mobile-cols="2" gap="16px">\n${some(4).map((t) => pic(t, 120, 60, 'full-at')).join('\n')}\n</grid>`,
  see(s) {
    for (const t of some(4)) {
      const cell = (s.room - 16 * (s.phone ? 1 : 3)) / (s.phone ? 2 : 4);
      s.ok(`${t} is inside the email`, s.picture(t).x >= s.left - 1 && s.picture(t).right <= s.right + 1, JSON.stringify(s.picture(t)));
      s.near(`${t} is as wide as it should be`, s.picture(t).w, s.phone ? cell : Math.min(120, s.picture(t).w));
    }
    if (s.phone) s.near('two on a line', s.picture('Two').y, s.picture('One').y);
  },
});

/* ---------- full width ---------- */

const btn = (t, more) => `<btn class="btn" href="https://example.com" ${more}>${t}</btn>`;
add('full width', 'btn width="100%"', { html: btn('One', 'width="100%"'), see: (s) => s.fills(s.painted('One')) });
add('full width', 'btn width="100%" in columns', {
  html: `<row gap="16px">${['One', 'Two'].map((t) => `<col width="50%">${btn(t, 'width="100%"')}</col>`).join('')}</row>`,
  see(s) {
    if (s.phone) return ['One', 'Two'].forEach((t) => s.fills(s.painted(t)));
    s.line([s.painted('One'), s.painted('Two')], { gap: 16, edges: true });
  },
});
add('full width', 'btn full-at', {
  html: btn('One', 'full-at="480px"'),
  see: (s) => (s.phone ? s.fills(s.painted('One')) : s.ok('fits its label', s.painted('One').w < 120, `${s.painted('One').w}px wide`)),
});
add('full width', 'btn full-at in the middle', {
  html: btn('One', 'full-at align="center"'),
  see: (s) => (s.phone ? s.fills(s.painted('One')) : s.near('in the middle', s.painted('One').x + s.painted('One').w / 2, s.left + s.room / 2)),
});
add('full width', 'img full-at', {
  html: pic('Van', 200, 100, 'full-at'),
  see(s) {
    const van = s.picture('Van');
    s.near('as wide as it should be', van.w, s.phone ? s.room : 200);
    // Without its picture nothing knows how tall it would be.
    if (!s.noPictures) s.near('keeps its shape', van.w / van.h, 2, 0.05);
  },
});
add('full width', 'img full-at in columns', {
  html: `<row gap="16px"><col width="50%">${pic('Van', 200, 100, 'full-at')}</col><col width="50%">${p('One')}</col></row>`,
  see(s) {
    s.near('as wide as it should be', s.picture('Van').w, s.phone ? s.room : Math.min(200, s.picture('Van').w));
    if (s.phone) s.pile([s.picture('Van'), s.text('One')], { gap: 16, edges: true });
  },
});
add('full width', 'an image wider than the email', {
  html: pic('Van', 1200, 400),
  says: 'mah/img-too-wide',
  unsure: { view: 'iPhone Mail, images off', why: 'Chromium lays a blocked picture out as words, which don’t shrink with their place. Whether Mail on an iPhone does was not seen.' },
  see(s) {
    s.fills(s.picture('Van'));
    if (!s.noPictures) s.near('keeps its shape', s.picture('Van').w / s.picture('Van').h, 3, 0.05);
  },
});
add('full width', 'a band across the window', {
  html: p('One'),
  box: 'full-bleed',
  see(s) {
    s.ok('its background goes to both edges', s.painted('One').w >= s.width - 1, `${s.painted('One').w} of ${s.width}px`);
    // At the email's width, and never closer to the window's edge than its padding.
    s.near('what is in it stays in the email', s.text('One').x, Math.max(20, s.left - 20));
  },
});

/* ---------- dark mode ---------- */

/** The dark picture where the email's own rules for the dark count, else the light one: never both, never none. */
const swapped = (s, light, dark) => {
  const [on, off] = s.dark === 'own' || s.dark === 'ogsc' ? [dark, light] : [light, dark];
  s.ok(`${on} shows, once`, s.count(on) === 1, `${s.count(on)} times`);
  s.ok(`${off} doesn’t`, s.count(off) === 0, `${s.count(off)} times`);
};
add('dark pictures', 'a logo', {
  html: `<box gap="16px">${pic('Light', 120, 40, 'dark-src="{{pics}}/Dark-120x40.png"')}${p('One')}</box>`,
  see(s) {
    swapped(s, 'Light', 'Dark');
    const shown = s.count('Light') ? s.picture('Light') : s.picture('Dark');
    s.near('120 wide', shown.w, 120);
    s.near('16px under it', s.text('One').y - shown.bottom, 16);
  },
});
add('dark pictures', 'in a link', { html: `<p><a href="https://example.com">${pic('Light', 120, 40, 'dark-src="{{pics}}/Dark-120x40.png"')}</a></p>`, see: (s) => swapped(s, 'Light', 'Dark') });
add('dark pictures', 'full-at', {
  html: pic('Light', 200, 100, 'full-at dark-src="{{pics}}/Dark-200x100.png"'),
  see(s) {
    swapped(s, 'Light', 'Dark');
    if (s.phone) s.fills(s.count('Light') ? s.picture('Light') : s.picture('Dark'));
  },
});
add('dark pictures', 'hidden on phones', {
  html: `${pic('Light', 120, 40, 'hide-on="mobile" dark-src="{{pics}}/Dark-120x40.png"')}${p('One')}`,
  see: (s) => (s.phone ? s.ok('neither shows', !s.count('Light') && !s.count('Dark'), 'one does') : swapped(s, 'Light', 'Dark')),
});
const LOOK = `<h2>One</h2>${p('Two')}<box class="card">${p('Three')}</box>${btn('Four', '')}`;
// Readable is checked in every drawing: nothing more to say here.
add('dark colours', 'none of its own', { html: LOOK, see: () => undefined });
add('dark colours', 'its own', { html: LOOK, dark: true, see: () => undefined });
// An iPhone swaps the picture only in an email that says it has a dark look, and then darkens nothing itself.
const LOGO = pic('Light', 120, 40, 'dark-src="{{pics}}/Dark-120x40.png"');
add('dark colours', 'none of its own, and a picture for the dark', { html: LOGO + LOOK, see: (s) => swapped(s, 'Light', 'Dark') });
add('dark colours', 'its own, and a picture for the dark', { html: LOGO + LOOK, dark: true, see: (s) => swapped(s, 'Light', 'Dark') });

export const CASES = list;
