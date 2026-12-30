/* The review page's own script. It runs from a file on any computer: no imports, nothing from the web. */
(async () => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const said = (text, bad) => {
    $('said').textContent = text;
    $('said').classList.toggle('bad', !!bad);
  };

  /** @type {import('../types').Deck} */
  let deck;
  try {
    const bytes = Uint8Array.from(atob($('deck').textContent.trim()), (c) => c.charCodeAt(0));
    deck = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  } catch {
    $('blank').hidden = false;
    $('blank').textContent = 'This page needs a newer browser. Open it in Chrome, Edge, Firefox or Safari of the last three years.';
    $('sheet').hidden = true;
    return;
  }
  document.querySelector('h1').textContent = deck.title;
  $('subject').textContent = deck.subject && deck.subject !== deck.title ? `Subject: ${deck.subject}` : '';
  $('ask').textContent = deck.note;
  $('ask').hidden = !deck.note;

  /* ---------- what was said, kept in this browser ---------- */
  const KEY = `mah-review:${deck.id}`;
  let state = { by: '', comments: [], verdict: '' };
  try {
    state = Object.assign(state, JSON.parse(localStorage.getItem(KEY) || '{}'));
    if (!state.by) state.by = localStorage.getItem('mah-review-name') || '';
  } catch {}
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      if (state.by) localStorage.setItem('mah-review-name', state.by);
    } catch {}
  };
  $('name').value = state.by;

  /* ---------- what is shown ---------- */
  const now = { case: 0, view: 'design', mobile: innerWidth < 760, dark: false };
  const viewOf = (id) => deck.views.find((v) => v.id === id) || deck.views[0];
  const option = (value, text) => Object.assign(document.createElement('option'), { value, textContent: text });
  deck.cases.forEach((name, i) => $('case').append(option(String(i), name || 'Email')));
  $('case-box').hidden = deck.cases.length < 2;
  const groups = new Map();
  deck.views.forEach((v) => {
    if (!v.group) return $('view').append(option(v.id, v.name));
    if (!groups.has(v.group)) {
      const g = Object.assign(document.createElement('optgroup'), { label: v.group });
      groups.set(v.group, g);
      $('view').append(g);
    }
    groups.get(v.group).append(option(v.id, v.name));
  });
  $('view-box').hidden = deck.views.length < 2;

  /** The page as light or dark as asked, whatever this computer is set to. */
  const tinted = (html, dark) => {
    const on = '(min-width:0)';
    const off = '(max-width:0)';
    const page = html
      .replace(/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, dark ? on : off)
      .replace(/\(\s*prefers-color-scheme\s*:\s*light\s*\)/gi, dark ? off : on);
    const takes = dark && /color-schemes?["'\s:=][^>;}]*dark/i.test(html);
    const style = `<style>:root{color-scheme:${takes ? 'dark' : 'light'}!important}html{overflow:hidden!important}body{cursor:crosshair}a,img{cursor:crosshair!important}</style>`;
    const at = page.search(/<\/head\s*>/i);
    return at < 0 ? style + page : page.slice(0, at) + style + page.slice(at);
  };

  let frame = null;
  let drawing = 0;
  const fit = () => {
    const doc = frame && frame.contentDocument;
    if (!doc || !doc.documentElement) return;
    frame.style.height = '0';
    frame.style.height = `${Math.max(120, Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0)))}px`;
    paintPins();
  };

  function show() {
    const v = viewOf(now.view);
    const k = `${now.case}|${v.id}|`;
    const n = deck.shots[k + (now.dark && v.dark ? 'd' : 'l')] ?? deck.shots[`${k}l`];
    $('case').value = String(now.case);
    $('view').value = v.id;
    $('desktop').setAttribute('aria-pressed', String(!now.mobile));
    $('mobile').setAttribute('aria-pressed', String(now.mobile));
    $('dark').setAttribute('aria-pressed', String(now.dark && v.dark));
    $('dark').disabled = !v.dark;
    $('dark').title = v.dark ? '' : `${v.name} has no dark preview`;
    $('sheet').hidden = n === undefined;
    $('blank').hidden = n !== undefined;
    closeBox();
    if (n === undefined) return Promise.resolve();
    const turn = ++drawing;
    $('sheet').style.width = v.width ? `${v.width}px` : now.mobile ? 'min(390px, 100%)' : '820px';
    const html = tinted(deck.pages[n].replace(/mah-file:(\d+);/g, (_, i) => deck.files[i] || ''), now.dark && v.dark);
    const next = document.createElement('iframe');
    next.setAttribute('sandbox', 'allow-same-origin');
    next.title = `${deck.title}, ${v.name}`;
    next.style.height = frame ? frame.style.height : '600px';
    return new Promise((done) => {
      next.addEventListener('load', () => {
        if (turn !== drawing) return done();
        const doc = next.contentDocument;
        doc.addEventListener('click', onClick, true);
        doc.addEventListener('auxclick', (e) => e.preventDefault(), true);
        doc.addEventListener('submit', (e) => e.preventDefault(), true);
        doc.addEventListener('keydown', onKey);
        fit();
        if (doc.fonts) doc.fonts.ready.then(() => turn === drawing && fit());
        done();
      });
      next.srcdoc = html;
      if (frame) frame.remove();
      frame = next;
      $('sheet').prepend(next);
    });
  }

  /* ---------- where a comment is ---------- */
  const words = (el) => (el.tagName === 'IMG' ? el.getAttribute('alt') || '' : (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()).slice(0, 300);
  const pathOf = (el, body) => {
    const way = [];
    for (let e = el; e && e !== body; e = e.parentElement) way.unshift(Array.prototype.indexOf.call(e.parentElement.children, e));
    return way.join('/');
  };
  /** The element a comment is on, in the page shown: at its place when it says the same, else where those words are. */
  const find = (c) => {
    const body = frame && frame.contentDocument && frame.contentDocument.body;
    if (!body) return null;
    let el = body;
    for (const i of c.path ? c.path.split('/') : []) el = el && el.children[i];
    if (el && el.tagName === c.tag && (!c.quote || words(el) === c.quote)) return el;
    if (!c.quote) return null;
    const all = Array.from(body.querySelectorAll('*'));
    return all.find((e) => e.tagName === c.tag && words(e) === c.quote) || all.reverse().find((e) => words(e).includes(c.quote)) || null;
  };
  const placeOf = (c) => {
    const el = find(c);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return { left: r.left + c.x * r.width, top: r.top + c.y * r.height };
  };

  let on = '';
  function paintPins() {
    $('pins').querySelectorAll('.pin').forEach((p) => p.remove());
    state.comments.forEach((c, i) => {
      const at = placeOf(c);
      if (!at) return;
      const pin = Object.assign(document.createElement('button'), { type: 'button', className: `pin${c.id === on ? ' on' : ''}`, textContent: String(i + 1), title: c.text });
      pin.style.left = `${at.left}px`;
      pin.style.top = `${Math.max(26, at.top)}px`;
      pin.setAttribute('aria-label', `Comment ${i + 1}: ${c.text}`);
      pin.addEventListener('click', () => (pick(c.id), openBox(at, c)));
      $('pins').append(pin);
    });
  }

  function paintList() {
    $('list').replaceChildren(
      ...state.comments.map((c, i) => {
        const li = document.createElement('li');
        li.className = c.id === on ? 'on' : '';
        li.tabIndex = 0;
        const span = (cls, text) => Object.assign(document.createElement('span'), { className: cls, textContent: text });
        const x = Object.assign(document.createElement('button'), { type: 'button', className: 'x', textContent: 'Delete' });
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          state.comments = state.comments.filter((o) => o.id !== c.id);
          changed();
        });
        const where = [c.view.name, c.view.width === 'mobile' ? 'mobile' : '', c.view.dark ? 'dark' : '', deck.cases.length > 1 ? c.view.case : ''].filter(Boolean).join(', ');
        li.append(span('n', String(i + 1)), span('t', c.text), x, Object.assign(span('w', c.quote ? `“${c.quote}”` : where), { title: where }));
        const go = () => goTo(c);
        li.addEventListener('click', go);
        li.addEventListener('keydown', (e) => e.target === li && e.key === 'Enter' && go());
        return li;
      }),
    );
    const n = state.comments.length;
    $('count').textContent = n ? String(n) : '';
    $('empty').hidden = n > 0;
  }
  const pick = (id) => {
    on = id;
    paintList();
    paintPins();
  };
  const changed = () => {
    keep();
    paintList();
    paintPins();
    said('');
  };

  async function goTo(c) {
    const same = now.case === Math.max(0, deck.cases.indexOf(c.view.case)) && now.view === c.view.id && now.mobile === (c.view.width === 'mobile') && now.dark === c.view.dark;
    if (!same) {
      Object.assign(now, { case: Math.max(0, deck.cases.indexOf(c.view.case)), view: viewOf(c.view.id).id, mobile: c.view.width === 'mobile', dark: c.view.dark });
      await show();
    }
    pick(c.id);
    const pin = $('pins').querySelector('.pin.on');
    if (pin) pin.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  }

  /* ---------- writing one ---------- */
  let box = null;
  function closeBox() {
    if (box) box.remove();
    box = null;
  }
  /** `c`: one already there, to change; else `anchor`: a new one. */
  function openBox(at, c, anchor) {
    closeBox();
    box = Object.assign(document.createElement('form'), { id: 'box' });
    const text = Object.assign(document.createElement('textarea'), { value: c ? c.text : '', placeholder: 'What should change here?', maxLength: 4000 });
    text.setAttribute('aria-label', 'Comment');
    const row = document.createElement('div');
    const no = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel' });
    const yes = Object.assign(document.createElement('button'), { type: 'submit', className: 'main', textContent: c ? 'Save' : 'Add comment' });
    no.addEventListener('click', closeBox);
    row.append(no, yes);
    box.append(text, row);
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = text.value.trim();
      if (!value) return text.focus();
      if (c) c.text = value;
      else {
        const v = viewOf(now.view);
        c = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: value, at: Date.now(), view: { case: deck.cases[now.case] || '', name: v.name, id: v.id, width: now.mobile ? 'mobile' : 'desktop', dark: now.dark && v.dark }, ...anchor };
        state.comments.push(c);
      }
      closeBox();
      on = c.id;
      changed();
    });
    text.addEventListener('keydown', (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && box.requestSubmit());
    const wide = $('sheet').clientWidth;
    box.style.left = `${Math.max(4, Math.min(at.left + 14, wide - 290))}px`;
    box.style.top = `${at.top + 8}px`;
    $('pins').append(box);
    text.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  }
  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (box && box.querySelector('textarea').value.trim()) return box.querySelector('textarea').focus();
    const doc = frame.contentDocument;
    const el = e.target.nodeType === 1 ? e.target : e.target.parentElement;
    if (!el || !doc.body.contains(el)) return;
    const r = el.getBoundingClientRect();
    const part = (n, size) => (size ? Math.round(Math.max(0, Math.min(1, n / size)) * 1000) / 1000 : 0);
    on = '';
    openBox({ left: e.clientX, top: e.clientY }, null, { path: pathOf(el, doc.body), tag: el.tagName, quote: words(el), x: part(e.clientX - r.left, r.width), y: part(e.clientY - r.top, r.height) });
  }
  function onKey(e) {
    if (e.key === 'Escape' && box) {
      e.preventDefault();
      closeBox();
    }
  }
  document.addEventListener('keydown', onKey);

  /* ---------- handing it in ---------- */
  $('name').addEventListener('input', () => {
    state.by = $('name').value.trim();
    keep();
    said('');
  });
  $('finish').addEventListener('submit', (e) => {
    e.preventDefault();
    const verdict = e.submitter ? e.submitter.value : 'approve';
    if (!state.by) {
      said('Add your name first, so they know who it is from.', true);
      return $('name').focus();
    }
    if (verdict === 'changes' && !state.comments.length) return said('Click on the email to say what should change.', true);
    state.verdict = verdict;
    keep();
    const safe = (s) => s.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);
    const name = `${safe(deck.title) || 'email'}-${safe(state.by) || 'reviewer'}.review.json`;
    const review = { mahmail: 'review', v: 1, deck: deck.id, title: deck.title, by: state.by, at: Date.now(), verdict, comments: state.comments };
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(review, null, 1)], { type: 'application/json' })), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    said(`${verdict === 'approve' ? 'Approved' : 'Changes requested'}. Send back the file you just downloaded: ${name}`);
  });

  /* ---------- the switches ---------- */
  $('case').addEventListener('change', () => ((now.case = Number($('case').value)), show()));
  $('view').addEventListener('change', () => {
    const v = viewOf($('view').value);
    now.view = v.id;
    if (v.device !== 'any') now.mobile = v.device === 'phone';
    void show();
  });
  /** An inbox has one width: the other one is its sister app, or the design. */
  const wide = (mobile) => () => {
    now.mobile = mobile;
    const v = viewOf(now.view);
    if (v.device !== 'any' && (v.device === 'phone') !== mobile) now.view = (deck.views.find((o) => o.group === v.group && (o.device === 'phone') === mobile) || deck.views[0]).id;
    void show();
  };
  $('desktop').addEventListener('click', wide(false));
  $('mobile').addEventListener('click', wide(true));
  $('dark').addEventListener('click', () => ((now.dark = !now.dark), show()));
  addEventListener('resize', fit);

  paintList();
  if (state.verdict) said(state.verdict === 'approve' ? 'You approved this.' : 'You requested changes.');
  await show();
  document.documentElement.dataset.ready = '';
})();
