/**
 * Runs in the app's page: what a person would see there, as data. It only
 * looks; every change is made by the runner's mouse and keyboard.
 */
window.ux = (() => {
  const ed = () => window.grapesjs.editors[0];
  const round = Math.round;
  const words = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const same = (a, b) => words(a).toLowerCase() === words(b).toLowerCase();

  /* ---------- the email ---------- */

  const NAMES = { p: 'text', img: 'image', btn: 'button', row: 'columns', col: 'column', ul: 'list', ol: 'list', li: 'item', hr: 'divider', td: 'cell', th: 'cell' };
  const kindOf = (c) => {
    const type = c.get('type');
    if (type === 'mahl-directive') return 'line';
    const tag = c.get('mahTag') || '';
    return /^h[1-6]$/.test(tag) ? 'heading' : NAMES[tag] || tag || type;
  };
  const blocks = () => {
    const out = [];
    const walk = (c, depth) =>
      c.components().models.forEach((k) => {
        // A component's own drawing isn't the email's, what is in its content area is.
        if (k.get('mahFrozen')) return walk(k, depth);
        if (k.get('type') === 'textnode') return;
        if (k.get('mahTag') || k.get('type') === 'mahl-directive') out.push({ c: k, depth });
        if (!['mahl-text', 'mahl-btn'].includes(k.get('type'))) walk(k, depth + 1);
      });
    walk(ed().getWrapper(), 0);
    return out;
  };
  const textOf = (c) => (['mahl-text', 'mahl-btn'].includes(c.get('type')) ? words(c.getEl()?.textContent) : c.get('type') === 'mahl-directive' ? words(c.get('mahValue')) : '');
  /** By its words, or its kind and which one (`image`, `box 2`, `last text`). */
  const find = (what) => {
    if (what === 'selected') return ed().getSelected();
    const root = ed().getWrapper();
    if (what === 'email' || what === `#${root.cid}`) return root;
    const list = blocks().map((b) => b.c);
    const byId = what.startsWith('#') && list.find((c) => `#${c.cid}` === what);
    if (byId) return byId;
    const said = list.filter((c) => textOf(c) && textOf(c).toLowerCase().startsWith(words(what).toLowerCase()));
    if (said.length) return said[0];
    const m = /^(last )?([a-z]+)(?: (\d+))?$/i.exec(words(what));
    const kind = m ? list.filter((c) => kindOf(c).toLowerCase() === m[2].toLowerCase()) : [];
    return m?.[1] ? kind[kind.length - 1] : kind[(Number(m?.[3]) || 1) - 1];
  };
  const inApp = (r) => {
    const f = ed().Canvas.getFrameEl();
    const b = f.getBoundingClientRect();
    const s = b.width / f.offsetWidth;
    return { x: b.left + r.left * s, y: b.top + r.top * s, w: r.width * s, h: r.height * s };
  };
  const seen = () => {
    // The email's page ends before the canvas does.
    const c = ed().Canvas.getFrameEl().closest('.gjs-cv-canvas').getBoundingClientRect();
    const f = ed().Canvas.getFrameEl().getBoundingClientRect();
    return { top: Math.max(c.top, f.top), bottom: Math.min(c.bottom, f.bottom) };
  };
  /** Whether a text of the email is being typed in. */
  const typing = () => !!ed().Canvas.getDocument().activeElement?.isContentEditable;
  /** The block's place in the app's window; scrolled to when it's out of view. */
  const block = (what, edge = 8) => {
    const c = find(what);
    const el = c?.getEl();
    if (!el) return null;
    /** A line of Velocity: its code beside the email, else where it is in it. */
    const where = () => {
      const code = document.querySelector(`.mah-lg-code[data-line="${c.cid}"]`)?.getBoundingClientRect();
      return code ? { x: code.left, y: code.top, w: code.width, h: code.height } : inApp(el.getBoundingClientRect());
    };
    let at = where();
    const view = seen();
    let scrolled = 0;
    if (at.y < view.top + edge || at.y + Math.min(at.h, 60) > view.bottom - edge) {
      const win = ed().Canvas.getWindow();
      const was = win.scrollY;
      el.scrollIntoView({ block: 'center' });
      scrolled = Math.abs(win.scrollY - was);
      at = where();
    }
    return { ...at, id: c.cid, kind: kindOf(c), text: textOf(c), scrolled: round(scrolled) };
  };

  /**
   * Where the dropped (or previewed) block is, seen from `target`. `known`: the
   * blocks from before; `moved`: the dragged one, when it was in the email.
   */
  const landed = (target, known, moved) => {
    const all = blocks().map((b) => b.c);
    // Into the email itself.
    if (target === ed().getWrapper().cid) return all.some((c) => (moved ? c.cid === moved : !known.includes(c.cid))) ? 'inside' : 'nowhere';
    const goal = all.find((c) => c.cid === target);
    if (!goal) return 'gone';
    const up = (c) => {
      const out = [c];
      for (let p = c.parent(); p; p = p.parent()) out.unshift(p);
      return out;
    };
    const fresh = moved ? all.filter((c) => c.cid === moved) : all.filter((c) => !known.includes(c.cid) && !up(goal).includes(c));
    if (!fresh.length) return up(goal).some((c) => c.parent() && !known.includes(c.cid)) ? 'around' : 'nowhere';
    const a = up(goal);
    const b = up(fresh[0]);
    let i = 0;
    while (a[i] && a[i] === b[i]) i++;
    // Side by side in the email itself, which isn't one of the blocks.
    const common = a[i - 1];
    if (!a[i] || !b[i]) return 'inside';
    const steps = b[i].index() - a[i].index();
    if (kindOf(common) === 'columns') return steps < 0 ? 'left' : 'right';
    const texts = common.components().models.filter((c) => c.get('mahTag') || c.get('type') === 'mahl-directive');
    // A condition that was moved is there from its `#if` to its `#end`.
    let last = texts.indexOf(b[i]);
    if (steps < 0 && /^#(if|foreach)/.test(textOf(b[i]))) {
      for (let depth = 0, n = last; n < texts.length; n++) {
        const code = kindOf(texts[n]) === 'line' ? textOf(texts[n]) : '';
        depth += /^#(if|foreach)/.test(code) ? 1 : /^#end/.test(code) ? -1 : 0;
        if (!depth) {
          last = n;
          break;
        }
      }
    }
    const apart = last - texts.indexOf(a[i]);
    if (common !== ed().getWrapper() && !known.includes(common.cid)) return 'with';
    return a[i] === goal && Math.abs(apart) === 1 ? (apart > 0 ? 'after' : 'before') : apart < 0 ? 'above' : 'below';
  };

  /** Where some words of a text begin and end. */
  const wordsAt = (what, some) => {
    const el = find(what)?.getEl();
    if (!el) return null;
    const doc = el.ownerDocument;
    const nodes = [];
    const walk = doc.createTreeWalker(el, 4);
    let all = '';
    while (walk.nextNode()) {
      nodes.push([walk.currentNode, all.length]);
      all += walk.currentNode.data.replace(/\s/g, ' ');
    }
    const at = all.indexOf(some);
    if (at < 0) return null;
    const edge = (n, end) => {
      const [node, from] = nodes.findLast(([, start]) => (end ? start < n : start <= n));
      const range = doc.createRange();
      const i = n - from;
      range.setStart(node, end ? i - 1 : i);
      range.setEnd(node, end ? i : i + 1);
      const r = inApp(range.getBoundingClientRect());
      return { x: end ? r.x + r.w - 0.5 : r.x + 0.5, y: r.y + r.h / 2 };
    };
    return { from: edge(at, false), to: edge(at + some.length, true) };
  };
  /** The handle that moves the selected block, in its toolbar. */
  const handle = () => {
    const items = [...document.querySelectorAll('.gjs-toolbar-item')].filter(shown);
    const el = items.find((x) => /move|drag/i.test(`${x.title} ${x.getAttribute('aria-label')} ${x.className}`));
    return el ? { ...middle(el), id: ed().getSelected()?.cid } : { names: items.map((x) => x.title || x.className) };
  };
  /** What lies over the email at this point: its words. Nothing when a click reaches the email. */
  const covered = (x, y) => {
    const top = document.elementFromPoint(x, y);
    const frame = ed().Canvas.getFrameEl();
    if (!top || top === frame || !top.closest('button,[role=menu],.mah-drag-label,.gjs-toolbar,.gjs-rte-toolbar')) return '';
    return words(top.closest('.mah-drag-label')?.textContent || top.closest('button')?.title || top.textContent) || 'a toolbar';
  };

  const flat = (c) => {
    const out = {};
    (c.get('mahAttrs') || []).forEach(({ name, value }) => {
      if (name !== 'style') return void (out[name] = value ?? 'on');
      String(value || '').split(';').forEach((d) => {
        const i = d.indexOf(':');
        if (i > 0) out[`style:${d.slice(0, i).trim()}`] = d.slice(i + 1).trim();
      });
    });
    return out;
  };
  /** Every block with its settings, to compare before and after a step. */
  const snapshot = () => blocks().map(({ c, depth }) => ({ id: c.cid, kind: kindOf(c), depth, text: textOf(c), attrs: flat(c) }));
  const outline = () => blocks().map(({ c, depth }) => `${'  '.repeat(depth)}${kindOf(c)}${textOf(c) ? ` “${textOf(c).slice(0, 60)}”` : ''}${c === ed().getSelected() ? '  ← selected' : ''}`).join('\n');
  const source = () => String(ed().runCommand('mah-source', { force: true }));

  /* ---------- the panels ---------- */

  const shown = (el) => !!el && el.offsetParent !== null && el.getBoundingClientRect().height > 0;
  const middle = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const scroller = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
    return null;
  };
  /** How far down one has to scroll from the top to see it all; then it is scrolled to. */
  const reach = (el) => {
    const box = scroller(el);
    if (!box) return { below: 0, scrolled: 0, y: round(middle(el).y) };
    const view = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const y = round(r.top - view.top + box.scrollTop);
    const below = Math.max(0, round(y + r.height - box.clientHeight));
    const was = box.scrollTop;
    if (r.top < view.top || r.bottom > view.bottom) el.scrollIntoView({ block: 'nearest' });
    return { below, scrolled: Math.abs(round(box.scrollTop - was)), y };
  };
  const tabEl = (name) => [...document.querySelectorAll('[role=tab]')].find((b) => (same(b.textContent, name) || same(b.getAttribute('aria-label'), name)) && shown(b));
  /** Where to click for a tab of the right panel; nothing when it's open. */
  const tab = (name) => {
    const el = tabEl(name);
    if (!el) return null;
    return el.getAttribute('aria-selected') === 'true' ? { open: true } : middle(el);
  };

  /** Its name, without the letters its picture is made of. */
  const labelOf = (el) => words([...el.querySelectorAll('span,div')].filter((x) => !x.children.length && words(x.textContent) && !x.closest('svg,[aria-hidden=true]')).pop()?.textContent || el.textContent);
  const elementList = () =>
    [...document.querySelectorAll('[data-mah-block]')].filter(shown).map((el) => {
      const group = el.closest('[data-group]');
      const all = group ? [...group.querySelectorAll('[data-mah-block]')].filter(shown) : [];
      return { el, id: el.dataset.mahBlock.replace(/^mahb-/, ''), label: labelOf(el), group: group?.getAttribute('aria-label') || '', place: all.indexOf(el) + 1 };
    });
  const elements = () => {
    const all = elementList();
    return all.map(({ el, ...e }, i) => {
      const box = scroller(el);
      const y = el.getBoundingClientRect().top - (box?.getBoundingClientRect().top ?? 0) + (box?.scrollTop ?? 0);
      return { ...e, order: i + 1, y: round(y), below: box ? Math.max(0, round(y + el.offsetHeight - box.clientHeight)) : 0 };
    });
  };
  /** An element by the words on it (or its id), scrolled to. */
  const element = (what) => {
    const all = elementList();
    const hit = all.find((e) => same(e.label, what)) || all.find((e) => e.id === what);
    if (!hit) return null;
    const { el, ...e } = hit;
    return { ...e, order: all.indexOf(hit) + 1, of: all.length, ...reach(el), ...{ at: middle(el) } };
  };

  const own = (sec) => words(sec?.querySelector(':scope > .mjf-sec-head .mjf-sec-title')?.firstChild?.nodeType === 3 ? sec.querySelector(':scope > .mjf-sec-head .mjf-sec-title').firstChild.textContent : [...(sec?.querySelector(':scope > .mjf-sec-head .mjf-sec-title')?.childNodes || [])].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''));
  const design = () => document.querySelector('.mjf-right');
  const rowList = () =>
    [...(design()?.querySelectorAll('.mjf-row') || [])].filter((r) => {
      if (r.hidden) return false;
      const panel = r.closest('[role=tabpanel]');
      return !panel || panel.offsetParent !== null || getComputedStyle(panel).display !== 'none';
    });
  /** The folded sections around a row, outermost first. */
  const folds = (row) => {
    const out = [];
    for (let s = row.closest('.mjf-sec'); s; s = s.parentElement?.closest('.mjf-sec')) if (s.classList.contains('mjf-sec-collapsible') && !s.hasAttribute('data-open')) out.unshift(s);
    return out;
  };
  const place = (row) => {
    const sec = row.closest('.mjf-sec');
    const outer = sec?.parentElement?.closest('.mjf-sec');
    const top = outer || sec;
    const all = [...(top?.querySelectorAll('.mjf-row') || [])];
    return { section: own(top), under: outer ? own(sec) : '', row: all.indexOf(row) + 1 };
  };
  const valueOf = (row) => {
    const parts = [...row.querySelectorAll('input:not([type=color]), select, textarea')].map((i) => (i.type === 'checkbox' ? (i.checked ? 'on' : 'off') : i.tagName === 'SELECT' ? words(i.selectedOptions[0]?.textContent) : i.value || `(${i.placeholder})`));
    const on = [...row.querySelectorAll('[role=radio][aria-checked=true],[role=checkbox][aria-checked=true],[aria-pressed=true]')].map((b) => b.title || b.getAttribute('aria-label') || words(b.textContent));
    return [...on, ...parts].join(' / ');
  };
  const rows = () =>
    rowList().map((r) => {
      const label = words(r.querySelector('.mjf-row-lab')?.textContent);
      const folded = folds(r).length > 0;
      const box = !folded && scroller(r);
      const y = box ? r.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop : 0;
      return { label, ...place(r), folded, below: box ? Math.max(0, round(y + r.offsetHeight - box.clientHeight)) : 0, value: valueOf(r) };
    });
  let current = null;
  /** A property by its label (and section when two have the same): what must be unfolded first, or where it is. */
  const field = (label, section) => {
    const hit = rowList().filter((r) => same(r.querySelector('.mjf-row-lab')?.textContent, label) && (!section || same(place(r).section, section)));
    const row = hit.find((r) => !folds(r).length) || hit[0];
    if (!row) return null;
    const [fold] = folds(row);
    if (fold) {
      const head = fold.querySelector('.mjf-sec-head');
      const r = reach(head);
      return { fold: own(fold), at: middle(head), ...r };
    }
    current = row;
    return { ...place(row), value: valueOf(row), ...reach(row), at: middle(row) };
  };
  /** Of the row found last: the control that takes `value`. `part`: which one, by its name (Vertical, Width…). */
  const control = (value, part) => {
    const row = current;
    const named = (el) => el.title || el.getAttribute('aria-label') || words(el.textContent);
    const starts = (el, s) => named(el).toLowerCase().startsWith(String(s).toLowerCase());
    const button = [...row.querySelectorAll('button')].filter(shown).find((b) => (b.getAttribute('role') === 'radio' || b.closest('.mjf-seg')) && (starts(b, value) || same(b.textContent, value)));
    if (button) return { kind: 'button', at: middle(button) };
    const box = row.querySelector('input[type=checkbox]');
    if (box && /^(on|off)$/.test(String(value))) return { kind: 'switch', done: box.checked === (value === 'on'), at: middle(box.closest('label') || box) };
    const fits = (el) => !part || starts(el, part) || starts(el.closest('label') || el, part);
    const select = [...row.querySelectorAll('select')].filter(shown).find(fits);
    const input = [...row.querySelectorAll('input:not([type=color]):not([type=checkbox]), textarea')].filter(shown).filter(fits);
    if (select && (!input.length || [...select.options].some((o) => same(o.textContent, value)))) return { kind: 'select', at: middle(select), options: [...select.options].map((o) => words(o.textContent)) };
    return input.length ? { kind: 'input', at: input.map(middle), names: input.map(named) } : null;
  };
  /** The list of a native select can't be clicked in a hidden browser: chosen here instead. */
  const choose = (value) => {
    const select = [...current.querySelectorAll('select')].find((s) => [...s.options].some((o) => same(o.textContent, value)));
    if (!select) return false;
    select.value = [...select.options].find((o) => same(o.textContent, value)).value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };
  const read = () => (current?.isConnected ? valueOf(current) : '');

  /** The spacing numbers drawn around the selected block. */
  const spacings = () =>
    [...document.querySelectorAll('.mjci-label')].filter(shown).map((el) => ({ side: el.dataset.side, kind: el.dataset.kind === 'pad' ? 'padding' : 'margin', value: Number(el.textContent) || 0, at: middle(el) }));
  const scale = () => ed().Canvas.getFrameEl().getBoundingClientRect().width / ed().Canvas.getFrameEl().offsetWidth;

  /* ---------- offers and menus ---------- */

  const bar = () => [...document.querySelectorAll('.mah-drag-label')].filter(shown).flatMap((b) => [...b.children].filter((c) => ['BUTTON', 'SPAN'].includes(c.tagName)).map((c) => ({ label: words(c.textContent), on: c.getAttribute('aria-current') === 'true', at: middle(c) })));
  const menu = () => [...document.querySelectorAll('[role=menu] [role^=menuitem]')].filter(shown).map((m) => ({ label: words(m.firstElementChild?.nextElementSibling?.textContent || m.textContent), all: words(m.textContent), at: middle(m) }));

  /** Buttons, choices and links anyone can see, by their words or title. */
  const buttons = () =>
    [...document.querySelectorAll('button,[role=button],[role=option],[role=menuitem],[role=radio],a,.gjs-rte-action,.gjs-toolbar-item')].filter(shown).map((el) => ({ names: [el.textContent, el.title, el.getAttribute('aria-label'), el.firstElementChild?.title].map(words).filter(Boolean), el }));
  const button = (label) => {
    const all = buttons();
    // The last one: a dialog is on top of the rest.
    const hit = all.findLast((b) => b.names.some((n) => same(n, label))) || all.findLast((b) => b.names.some((n) => n.toLowerCase().startsWith(label.toLowerCase())));
    return hit ? { ...reach(hit.el), at: middle(hit.el) } : null;
  };
  /** What the buttons in sight are called (their words, else what they say when pointed at). */
  const buttonNames = () => [...new Set(buttons().map((b) => b.names.find(Boolean)).filter(Boolean).map((n) => n.slice(0, 40)))];
  /** The toolbars over the email: of a block, or of the text being edited. */
  const tools = () => [...document.querySelectorAll('.gjs-rte-action,.gjs-toolbar-item')].filter(shown).map((el) => words(el.title || el.getAttribute('aria-label') || el.firstElementChild?.title || el.textContent)).filter(Boolean);
  /** An input by its label, title or grey text. */
  const input = (label) => {
    const named = (el) => [el.title, el.getAttribute('aria-label'), el.placeholder, el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent : el.value, el.closest('label')?.textContent, el.labels?.[0]?.textContent];
    const hit = [...document.querySelectorAll('input,textarea,select')].filter(shown).findLast((el) => named(el).some((n) => n && words(n).toLowerCase().startsWith(label.toLowerCase())));
    if (hit?.tagName === 'SELECT') current = hit.parentElement;
    return hit ? { ...reach(hit), at: middle(hit), select: hit.tagName === 'SELECT' } : null;
  };
  /** What's in an open dialog, menu or list. */
  /** What's marked in a text being edited. */
  const marked = () => String(ed().Canvas.getWindow().getSelection() || '');
  const dialog = () => {
    const box = [...document.querySelectorAll('dialog[open],[role=dialog],[role=menu],[role=listbox],[popover]')].filter(shown).pop();
    if (!box) return null;
    return { says: words(box.innerText).slice(0, 400), buttons: [...box.querySelectorAll('button,[role^=menuitem],[role=option],[role=radio]')].filter(shown).map((b) => words(b.textContent) || b.title || b.getAttribute('aria-label')), inputs: [...box.querySelectorAll('input,textarea,select')].filter(shown).map((i) => i.getAttribute('aria-label') || i.title || i.placeholder || i.type) };
  };
  const selected = () => {
    const c = ed().getSelected();
    return c ? `${kindOf(c)}${textOf(c) ? ` “${textOf(c).slice(0, 40)}”` : ''}` : 'nothing';
  };

  const selectedBlock = () => {
    const c = ed().getSelected();
    return c ? { id: c.cid, kind: kindOf(c), text: textOf(c) } : null;
  };

  /** Widths of the columns in the first row, as drawn. */
  const columns = () => blocks().filter((b) => kindOf(b.c) === 'column').map((b) => round(b.c.getEl().getBoundingClientRect().width));

  /** The device on show, as its button and the width chip say. */
  const device = () => {
    const on = document.querySelector('[role=radio][data-tier][aria-checked=true]');
    return on ? `${words(on.textContent)}, ${ed().Canvas.getFrameEl().offsetWidth} wide` : '';
  };
  /** How tall a screen has to be to show the whole email. */
  const tall = () => Math.ceil(ed().Canvas.getDocument().body.scrollHeight * scale());

  /* ---------- how it came out ---------- */

  /** Every text and picture with its drawn size, line height and the space above it (px of the email). */
  const measure = () => {
    let end = 0;
    return blocks().map((b) => b.c).filter((c) => ['text', 'heading', 'item', 'button', 'image'].includes(kindOf(c)) && c.getEl()?.offsetWidth).map((c) => {
      const r = c.getEl().getBoundingClientRect();
      const style = getComputedStyle(c.getEl());
      const out = { kind: kindOf(c), says: textOf(c) || String(c.getAttributes().src || c.getEl().getAttribute('src') || '').slice(0, 40), x: round(r.x), width: round(r.width), height: round(r.height), size: parseFloat(style.fontSize), line: parseFloat(style.lineHeight), above: round(r.top - end) };
      end = r.bottom;
      return out;
    });
  };

  /** Sizes and distances of a card with a picture and texts, as drawn (px of the email). */
  const card = (texts) => {
    const found = texts.map((t) => blocks().find((b) => textOf(b.c).toLowerCase().startsWith(t.toLowerCase()))?.c);
    const image = blocks().map((b) => b.c).filter((c) => kindOf(c) === 'image').pop();
    if (found.some((c) => !c) || !image) return { missing: [...texts.filter((_, i) => !found[i]), ...(image ? [] : ['image'])] };
    const parents = (c) => {
      const out = [];
      for (let p = c.parent(); p; p = p.parent()) out.push(p);
      return out;
    };
    const box = parents(image).find((p) => kindOf(p) === 'box' && found.every((f) => parents(f).includes(p)));
    // The words themselves, not the block as wide as its column.
    const ink = (c) => {
      const range = c.getEl().ownerDocument.createRange();
      range.selectNodeContents(c.getEl());
      return range.getBoundingClientRect();
    };
    const pic = image.getEl().getBoundingClientRect();
    const inks = found.map(ink);
    const top = Math.min(...inks.map((r) => r.top));
    const bottom = Math.max(...inks.map((r) => r.bottom));
    const left = Math.min(...inks.map((r) => r.left));
    const out = { icon: `${round(pic.width)}×${round(pic.height)}`, beside: left >= pic.right - 1, gap: round(left - pic.right), offCentre: round((pic.top + pic.bottom) / 2 - (top + bottom) / 2), between: inks.length > 1 ? round(inks[1].top - inks[0].bottom) : 0, box: !!box, bold: Number(getComputedStyle(found[0].getEl()).fontWeight) >= 600 };
    if (box) {
      const b = box.getEl().getBoundingClientRect();
      const style = getComputedStyle(box.getEl());
      Object.assign(out, { fill: style.backgroundColor, corners: style.borderTopLeftRadius, above: round(Math.min(pic.top, top) - b.top), below: round(b.bottom - Math.max(pic.bottom, bottom)), left: round(pic.left - b.left) });
      out.uneven = Math.abs(out.above - out.below);
    }
    const at = blocks();
    const root = box || parents(image).find((p) => found.every((f) => parents(f).includes(p)));
    const shape = (c) => `${kindOf(c)}${['text', 'heading', 'image'].includes(kindOf(c)) ? '' : `(${at.filter((b) => b.c.parent() === c).map((b) => shape(b.c)).join(' ')})`}`;
    return { ...out, shape: root ? shape(root) : '' };
  };

  return { block, landed, handle, wordsAt, covered, snapshot, outline, source, tab, elements, element, rows, field, control, choose, read, spacings, scale, bar, menu, button, buttonNames, input, dialog, tools, marked, selected, selectedBlock, columns, card, device, tall, measure, typing, ready: () => !!window.grapesjs?.editors?.[0]?.getWrapper?.()?.getEl?.()?.isConnected && !!document.querySelector('[data-elements]') };
})();
