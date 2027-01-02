/**
 * What is true of an element, by the browser's own DevTools protocol and not
 * by anything of ours: the rules for it, and who wins each property.
 */
const INHERITED = /^(color|font-.+|line-height|letter-spacing|word-spacing|text-(align|align-last|transform|indent|shadow)|word-break|overflow-wrap|hyphens|quotes|white-space|list-style-.+|visibility|direction|cursor|border-collapse|border-spacing|-webkit-text-size-adjust|mso-line-height-rule)$/;
/** Chromium's newer names, as the properties people write. */
const CALLED = { 'text-wrap-mode': 'white-space', 'white-space-collapse': 'white-space', 'background-position-x': 'background-position', 'background-position-y': 'background-position', 'text-size-adjust': '-webkit-text-size-adjust', 'baseline-shift': 'vertical-align', 'alignment-baseline': 'vertical-align', 'baseline-source': 'vertical-align', '-webkit-border-horizontal-spacing': 'border-spacing', '-webkit-border-vertical-spacing': 'border-spacing', 'margin-inline-start': 'margin-left', 'margin-inline-end': 'margin-right', 'font-variant-caps': 'font-variant' };
/** A selector, however it is spaced and quoted. */
const plain = (s) => tidy(s).replace(/["'\s]/g, '').toLowerCase();
const tidy = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
const cmp = (a, b) => a.a - b.a || a.b - b.b || a.c - b.c;

export async function openTruth(page) {
  const sheets = new Map();
  page.on((m) => {
    if (m.method === 'CSS.styleSheetAdded') sheets.set(m.params.header.styleSheetId, m.params.header);
  });
  await page.send('DOM.enable');
  await page.send('CSS.enable');
  const expands = new Map();
  /** What each of these says, in single properties; nothing: a browser drops it. */
  const expand = async (list) => {
    const fresh = [...new Set(list.map((d) => `${d.name}:${d.value}`))].filter((k) => !expands.has(k));
    if (!fresh.length) return;
    const got = await page.run(`(() => { const el = document.createElement('i'); return ${JSON.stringify(fresh)}.map((k) => { el.style.cssText = k; return [...el.style]; }); })()`);
    fresh.forEach((k, i) => {
      const name = k.slice(0, k.indexOf(':'));
      // Of another program: no browser's to judge.
      expands.set(k, /^(-?mso-|-ms-|-moz-)/.test(name) || (/^-webkit-/.test(name) && !got[i].length) ? [name] : [...new Set(got[i].map((n) => (n in CALLED ? CALLED[n] : n)).filter(Boolean))]);
    });
  };

  return {
    /** The page as it is now: call again after it changed. */
    async look(given) {
      // A browser reads every line end as one letter.
      const source = given.replace(/\r\n/g, '\n');
      const raw = (i) => (source.length === given.length ? i : i + source.slice(0, i).split('\n').length - 1);
      const { root } = await page.send('DOM.getDocument', { depth: -1, pierce: true });
      const nodes = new Map();
      const walk = (n, up) => {
        let at = up;
        if (n.nodeType === 1) {
          const attrs = {};
          for (let i = 0; i < (n.attributes?.length ?? 0); i += 2) attrs[n.attributes[i]] = n.attributes[i + 1];
          at = { id: n.nodeId, m: attrs['data-m'], up, tag: n.localName };
          if (at.m && !nodes.has(at.m)) nodes.set(at.m, at);
        }
        n.children?.forEach((c) => walk(c, at));
        if (n.contentDocument) walk(n.contentDocument, null);
      };
      walk(root, null);

      // Brackets in notes are none.
      const bare = source.replace(/\/\*[\s\S]*?\*\/|#\*[\s\S]*?\*#/g, (t) => t.replace(/[{};]/g, ' '));
      const lineAt = (i) => source.slice(0, i).split('\n').length;
      const places = new Map();
      /** Where a rule is in the email: its body as written, and the selector before that. */
      const placeOf = (rule) => {
        const key = `${rule.style.styleSheetId}|${rule.style.range?.startLine}|${rule.style.range?.startColumn}`;
        if (places.has(key)) return places.get(key);
        const body = rule.style.cssText;
        const head = plain(rule.selectorList.text);
        const found = [];
        for (let i = source.indexOf(body); i >= 0 && body; i = source.indexOf(body, i + 1)) {
          const open = bare.lastIndexOf('{', i);
          if (open !== i - 1) continue;
          const from = Math.max(bare.lastIndexOf('}', open), bare.lastIndexOf('{', open - 1), bare.lastIndexOf(';', open), source.indexOf('>', source.lastIndexOf('<style', open))) + 1;
          if (plain(source.slice(from, open).replace(/##.*|#end/g, '')).endsWith(head)) found.push([i, from]);
        }
        // The same rule written twice: which of them it is can't be told.
        const [[body_, from] = []] = found;
        // Its first word: what stands before it is notes.
        const notes = from === undefined ? 0 : /^(\s|\/\*[\s\S]*?\*\/|<!--|##.*\n|#if\([^)]*\)|#\{?(?:else|end)\b\}?|#\*[\s\S]*?\*#)*/.exec(source.slice(from))[0].length;
        const out = found.length === 1 ? { body: raw(body_), line: lineAt(from + notes) } : found.length ? { many: found.map((f) => raw(f[0])) } : null;
        places.set(key, out);
        return out;
      };

      const kept = new Map();
      /** What is said on one element itself, the weakest first. */
      const own = (n) => {
        if (!kept.has(n.id))
          kept.set(
            n.id,
            (async () => {
              const s = await page.send('CSS.getMatchedStylesForNode', { nodeId: n.id });
              const written = (style) => style.cssProperties.filter((p) => p.range && !p.disabled && !/^\/\*/.test(p.text ?? '')).map((p) => ({ name: p.name.toLowerCase(), value: tidy(p.value.replace(/\s*!\s*important\s*$/i, '')), important: !!p.important || /!\s*important/i.test(p.text ?? '') }));
              const rules = (s.matchedCSSRules ?? []).map(({ rule, matchingSelectors }) => {
                const spec = matchingSelectors.map((i) => rule.selectorList.selectors[i].specificity).filter(Boolean).sort(cmp).pop();
                return { agent: rule.origin !== 'regular', selector: tidy(rule.selectorList.text), spec: spec && [spec.a, spec.b, spec.c], place: rule.origin === 'regular' ? placeOf(rule) : null, media: (rule.media ?? []).map((m) => m.text), decls: rule.origin === 'regular' ? written(rule.style) : rule.style.cssProperties.filter((p) => !p.disabled).map((p) => ({ name: p.name, value: p.value, important: !!p.important })) };
              });
              const inline = s.inlineStyle ? written(s.inlineStyle) : [];
              const attrs = (s.attributesStyle?.cssProperties ?? []).map((p) => ({ name: p.name, value: p.value, important: false }));
              await expand([...rules.flatMap((r) => r.decls), ...inline, ...attrs]);
              const list = [];
              const add = (decls, layer, about) => decls.forEach((d) => list.push({ ...d, ...about, layer, longs: expands.get(`${d.name}:${d.value}`) ?? [] }));
              rules.forEach((r) => r.agent && add(r.decls, 0, { browser: true }));
              add(attrs, 1, { attr: true });
              rules.forEach((r) => r.agent || add(r.decls, 2, { rule: r }));
              add(inline, 3, { own: true });
              list.forEach((d, i) => (d.at = i));
              list.sort((a, b) => Number(a.important) - Number(b.important) || a.layer - b.layer || a.at - b.at);
              return { rules: rules.filter((r) => !r.agent), list };
            })(),
          );
        return kept.get(n.id);
      };
      return {
        names: [...nodes.keys()],
        async of(m) {
          const n = nodes.get(m);
          if (!n) return null;
          const winners = {};
          const mine = await own(n);
          for (let at = n; at; at = at.up) {
            const { list } = await own(at);
            const level = {};
            list.forEach((d) => d.longs.forEach((long) => (at === n || INHERITED.test(long)) && (level[long] = { name: d.name, value: d.value, important: d.important, attr: d.attr, own: d.own, browser: d.browser, rule: d.rule, inherited: at !== n, of: at.m })));
            for (const [long, w] of Object.entries(level)) winners[long] ??= w;
          }
          return { rules: mine.rules, said: mine.list.filter((d) => d.rule || d.own), winners, tag: n.tag };
        },
      };
    },
  };
}
