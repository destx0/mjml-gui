/**
 * Colours that reach what they are meant for. A stylesheet gives texts and
 * links their own colour (`p { color: … }`), which wins over the colour of the
 * block around them: so a section's text colour is also written on its texts,
 * and links get theirs on the links themselves.
 */
import type { Component, Editor } from 'grapesjs';
import { batch, drawNow } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { parseDecls, printStyle } from '../css';
import { readAttr, setAttrs } from './attrs';
import { createMahBinding } from './binding';
import { T } from './convert';
import { virtualBinding } from './designRows';
import { contentOf } from './drag/kinds';

const COLOR = 'style:color';
/** What a block's texts take from it. Sizes: not its headings, which stand out by theirs. */
type Look = 'color' | 'font-size' | 'line-height';
const LOOKS: Look[] = ['color', 'font-size', 'line-height'];
const takes = (t: Component, look: string) => look === COLOR || !/^h[1-6]$/.test(String(t.get('mahTag')));
const holds = (c: Component) => c.get('type') === T.box || c.get('type') === T.col;

/** The texts in a block, but not those of a block in it with a colour (size…) of its own. */
function textsIn(c: Component, attr = COLOR): Component[] {
  if (c.get('mahFrozen')) return [];
  if (c.get('type') === T.text) return takes(c, attr) ? [c] : [];
  return c.components().models.flatMap((k: Component) => (holds(k) && readAttr(k, attr) ? [] : textsIn(k, attr)));
}

/** The text colour (size, line height) of a section, box or column: its own, and that of its texts that had no other. */
export function textLookBinding(editor: Editor, cmp: Component, b: Binding, look: Look): Binding {
  const attr = `style:${look}`;
  if (!holds(cmp)) return b;
  /** What each had before a colour being picked was tried on it. */
  let before: { b: Binding; was: string }[] | undefined;
  const followers = () => {
    const own = b.get(attr).value;
    return textsIn(cmp, attr)
      .map((t) => createMahBinding(editor, t))
      .map((t) => ({ b: t, was: t.get(attr).inherited ? '' : t.get(attr).value }))
      .filter(({ was }) => !was || was === own);
  };
  const together = (run: () => void) => batch(() => void editor.UndoManager.group(run));
  return {
    ...b,
    get tier() {
      return b.tier;
    },
    set(values, opts) {
      const list = before ?? followers();
      before = opts?.transient ? list : undefined;
      const all = () => [b, ...list.map((t) => t.b)].forEach((t) => t.set(values, opts));
      opts?.transient ? batch(all) : together(all);
    },
    forget: () => void (before = undefined),
    commit(values, from) {
      const list = before ?? followers();
      before = undefined;
      together(() => {
        b.commit(values, from);
        list.forEach((t) => t.b.commit(values, { [attr]: t.was }));
      });
    },
    // On a device: the texts that took it lose it as well.
    reset(attrs) {
      const list = followers();
      together(() => [b, ...list.map((t) => t.b)].forEach((t) => t.reset(attrs)));
    },
  };
}

/** Line heights written along with a size, by component and device: they go on following it. */
const following = new WeakMap<Component, Record<string, string>>();

/**
 * The text size, with the line height in proportion: a stylesheet's is often
 * in px, made for its own size (`16px/24px`). One set by hand stays.
 */
export function textSizeBinding(editor: Editor, cmp: Component, b: Binding): Binding {
  const size = textLookBinding(editor, cmp, b, 'font-size');
  const lines = textLookBinding(editor, cmp, b, 'line-height');
  const measure = () => {
    const el = (holds(cmp) ? textsIn(cmp, 'style:font-size')[0] : cmp)?.getEl?.() as HTMLElement | undefined;
    const css = el?.ownerDocument.defaultView?.getComputedStyle(el);
    return { size: parseFloat(css?.fontSize || ''), line: parseFloat(css?.lineHeight || '') };
  };
  const ownOf = (of: Binding, attr: string) => {
    const v = of.get(attr);
    return v.inherited ? '' : v.value;
  };
  const own = () => ownOf(lines, 'style:line-height');
  /**
   * With the size gone its line height goes too, unless it was set by hand. One from
   * before the email was opened again tells by its ratio: that of the stylesheet's.
   */
  const dropLine = (line: string, free: boolean, size: number) => {
    lines.set({ 'style:line-height': '' });
    if (free) return;
    drawNow();
    const now = measure();
    const auto = `${Math.round((size * now.line) / now.size)}px`;
    if (line !== auto) lines.set({ 'style:line-height': line });
  };
  /** From before a size being tried out. */
  let from: ReturnType<typeof measure> | undefined;
  const follow = (run: () => void) => {
    const was = from ?? measure();
    from = undefined;
    const mine = following.get(cmp) ?? {};
    editor.UndoManager.group(() => {
      const line = own();
      const free = !line || mine[b.tier] === line;
      run();
      if (!ownOf(size, 'style:font-size')) return void (line && dropLine(line, free, was.size));
      if (!free) return;
      drawNow();
      const now = measure();
      // `1.5` follows by itself.
      if (!(was.size > 0 && was.line > 0 && now.size > 0) || now.size === was.size || now.line !== was.line) return;
      const next = `${Math.round((now.size * was.line) / was.size)}px`;
      following.set(cmp, { ...mine, [b.tier]: next });
      lines.set({ 'style:line-height': next });
    });
  };
  return {
    ...size,
    get tier() {
      return b.tier;
    },
    set(values, opts) {
      if (!opts?.transient) return follow(() => size.set(values, opts));
      from ??= measure();
      size.set(values, opts);
    },
    forget() {
      from = undefined;
      size.forget?.();
    },
    commit: (values, before) => follow(() => size.commit(values, before)),
    reset: (attrs) => follow(() => size.reset(attrs)),
  };
}

/** New texts in a block with a text colour (size, line height) of its own take it. */
export function takeColorAround(list: Component[]): void {
  list.forEach((c) =>
    LOOKS.forEach((look) => {
      const attr = `style:${look}`;
      // A new block with a colour of its own (Cover) gives it to its texts as well.
      let around = holds(c) ? c : c.parent();
      while (around && !(holds(around) && readAttr(around, attr))) around = around.parent();
      const value = around && readAttr(around, attr);
      value && textsIn(c, attr).forEach((t) => readAttr(t, attr) || setAttrs(t, { [attr]: value }));
    }),
  );
}

const LINK = /<a\b([^>]*)>/gi;
const STYLE = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const styleOf = (attrs: string) => {
  const m = STYLE.exec(attrs);
  return parseDecls(m ? (m[1] ?? m[2]) : '');
};
const withLinks = (cmp: Component) => textsIn(cmp).filter((t) => /<a\b/i.test(contentOf(t)));

export const hasLinks = (cmp: Component) => withLinks(cmp).length > 0;

/** The colour of the links in a text, or in all texts of a block. */
export function linkColorBinding(editor: Editor, cmp: Component, b: Binding): Binding {
  return virtualBinding(
    b,
    () => {
      const [first] = withLinks(cmp).flatMap((t) => Array.from(contentOf(t).matchAll(LINK)));
      return (first && styleOf(first[1]).find((d) => d.prop === 'color')?.value) || '';
    },
    (values, opts) => {
      // Written when it's chosen: a text is drawn anew each time.
      if (opts?.transient) return;
      const color = Object.values(values)[0] || '';
      batch(() =>
        editor.UndoManager.group(() =>
          withLinks(cmp).forEach((t) => {
            const next = contentOf(t).replace(LINK, (_all, attrs: string) => {
              const decls = [...styleOf(attrs).filter((d) => d.prop !== 'color'), ...(color ? [{ prop: 'color', value: color, important: false }] : [])];
              const rest = attrs.replace(STYLE, '');
              return `<a${rest}${decls.length ? ` style="${printStyle(decls).replace(/"/g, "'")}"` : ''}>`;
            });
            if (t.components().length) t.components('');
            t.set('content', next);
          }),
        ),
      );
    },
  );
}
