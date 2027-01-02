/** One drawing of an email, as `cases.mjs` asks about it: where things are, and whether that is right. */
const PX = 1;
const shift = (r) => ({ ...r, right: r.x + r.w, bottom: r.y + r.h });
const round = (n) => Math.round(n * 100) / 100;

export function sheetOf(m, view, data, note) {
  const text = (name) => m.texts[name]?.[0];
  const need = (found, name) => {
    if (!found) throw new Error(`“${name}” doesn’t show`);
    return { ...shift(found), name };
  };
  const [top, end] = ['Top', 'End'].map((name) => need(text(name)?.paint, name));
  const s = {
    ...view,
    data,
    /** Columns stack there. */
    phone: view.media && view.width <= 480,
    left: top.x + 20,
    right: top.right - 20,
    room: top.w - 40,
    /** Too narrow for the email, and no style sheet to keep them beside each other: fluid columns go onto more lines. */
    wraps: view.styles === false && top.w < 599,
    text: (name) => need(text(name)?.block, name),
    /** The coloured thing it is in. */
    painted: (name) => need(text(name)?.paint, name),
    picture: (name) => need(m.pictures[name]?.[0], name),
    count: (name) => m.pictures[name]?.length ?? 0,
    ok: (what, right, saw, known) => note({ what, right: !!right, saw, known }),
    near: (what, is, should, off = PX, known) => note({ what, right: Math.abs(is - should) <= off, saw: `${round(is)}, should be ${round(should)}`, known }),

    /** Under each other, `gap` apart. `edges`: nothing over above and below. `full`: each as wide as its place. */
    pile(all, { gap, edges, full }) {
      const list = all.filter(Boolean);
      list.forEach((r, i) => {
        if (i) s.near(`${gap}px between ${list[i - 1].name} and ${r.name}`, r.y - list[i - 1].bottom, gap);
        if (full) s.fills(r);
      });
      if (!edges) return;
      s.near(`nothing over above ${list[0].name}`, list[0].y - top.bottom, 20);
      s.near(`nothing over under ${list.at(-1).name}`, end.y - list.at(-1).bottom, 20);
      // What should not be there.
      const names = list.map((r) => r.name);
      for (const other of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight']) if (!names.includes(other)) s.ok(`${other} doesn’t show`, !text(other), 'it does');
    },
    /** Beside each other, left to right. */
    line(list, { gap, edges, equal, known }) {
      list.forEach((r, i) => {
        if (!i) return;
        s.near(`${gap}px between ${list[i - 1].name} and ${r.name}`, r.x - list[i - 1].right, gap);
        s.near(`${r.name} is on the line`, r.y, list[0].y);
      });
      if (edges) {
        s.near('starts at the left edge', list[0].x, s.left);
        s.near('ends at the right edge', list.at(-1).right, s.right);
      }
      if (!equal) return;
      const off = Math.max(...list.map((r) => r.w)) - Math.min(...list.map((r) => r.w));
      // (More than the gap is no longer its share.)
      s.near('columns of one width', off, 0, PX, s.room < 559 && off <= gap / 2 + PX ? known : undefined);
    },
    /** `cols` a line, in order. */
    cells(list, { cols, gap, rowGap, rtl, known }) {
      for (let i = 0; i < list.length; i += cols) {
        const line = list.slice(i, i + cols);
        const whole = line.length === cols;
        const shown = rtl ? [...line].reverse() : line;
        s.line(shown, { gap, edges: whole, equal: true, known });
        if (!whole) s.near(`${line[0].name} starts at the edge`, rtl ? line[0].right : line[0].x, rtl ? s.right : s.left);
        if (i) s.near(`${rowGap}px above ${line[0].name}`, line[0].y - list[i - cols].bottom, rowGap);
      }
    },
    /** Too narrow for all of them, and no media query says to stack: on as many lines as it takes, each from the edge. */
    wrapped(list, { gap, from = 'left' }) {
      let above;
      for (const line of Map.groupBy(list, (r) => Math.round(r.y)).values()) {
        const names = line.map((r) => r.name).join(', ');
        const [start, edge] = from === 'left' ? [Math.min(...line.map((r) => r.x)), s.left] : [Math.max(...line.map((r) => r.right)), s.right];
        s.near(`the line of ${names} starts at the edge`, start, edge);
        if (above) s.near(`${gap}px above ${names}`, line[0].y - above.bottom, gap);
        above = line[0];
      }
      s.ok('the first is on top', list.every((r, i) => !i || r.y >= list[i - 1].y), list.map((r) => `${r.name} ${round(r.y)}`).join(', '));
      s.ok('nobody is squeezed', list.every((r) => r.w >= 100), list.map((r) => round(r.w)).join(', '));
    },
    fills(r) {
      s.near(`${r.name} starts at the left edge`, r.x, s.left);
      s.near(`${r.name} is as wide as its place`, r.w, s.room);
    },
  };
  return s;
}

/** What has to be true of every drawing. */
export function always(m, view, note) {
  note({ what: 'no sideways scrolling', right: m.over <= 0, saw: `${m.over}px too wide` });
  for (const [name, all] of Object.entries(m.texts))
    for (const t of all) {
      note({ what: `“${name}” is not cut off`, right: !t.cut, saw: `by a <${t.cut}>` });
      note({ what: `“${name}” is inside the window`, right: t.text.x >= -1 && t.text.x + t.text.w <= m.width + 1, saw: `${round(t.text.x)} to ${round(t.text.x + t.text.w)} of ${m.width}` });
      note({ what: `“${name}” can be read`, right: t.contrast >= 4.5, saw: `${t.contrast.toFixed(1)}:1, ${t.colors}` });
    }
  for (const [name, all] of Object.entries(m.pictures))
    for (const r of all) {
      note({ what: `${name} is not cut off`, right: !r.cut, saw: `by a <${r.cut}>` });
      note({ what: `${name} is inside the window`, right: r.x >= -1 && r.x + r.w <= m.width + 1, saw: `${round(r.x)} to ${round(r.x + r.w)} of ${m.width}` });
      note({ what: view.noPictures ? `${name} is blocked, with words for it` : `${name} loaded`, right: view.noPictures ? !r.loaded && !!r.alt : r.loaded, saw: `alt “${r.alt}”` });
    }
}

/** Is the canvas what the email is? */
export function same(canvas, email, note) {
  for (const kind of ['texts', 'pictures']) {
    for (const name of new Set([...Object.keys(canvas[kind]), ...Object.keys(email[kind])])) {
      const [a, b] = [canvas[kind][name] ?? [], email[kind][name] ?? []];
      note({ what: `${name} shows as often`, right: a.length === b.length, saw: `${a.length} times on the canvas, ${b.length} in the email` });
      if (a.length !== b.length) continue;
      a.forEach((x, i) => {
        const parts = kind === 'pictures' ? [['', x, b[i]]] : [['the words of ', x.text, b[i].text]];
        if (x.paint && b[i].paint) parts.push(['the colour around ', x.paint, b[i].paint]);
        // A button's own block is its words in one and all of it in the other: its colour says where it is.
        if (x.block && !x.link) parts.push(['the block of ', x.block, b[i].block]);
        for (const [of, p, q] of parts) {
          const off = ['x', 'y', 'w', 'h'].filter((k) => Math.abs(p[k] - q[k]) > PX);
          note({ what: `${of}${name}: the same place`, right: !off.length, saw: off.map((k) => `${k} ${round(p[k])} on the canvas, ${round(q[k])} in the email`).join('; ') });
        }
      });
    }
  }
}
