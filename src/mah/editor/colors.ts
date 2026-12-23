/**
 * Colours that reach what they are meant for. A stylesheet gives texts and
 * links their own colour (`p { color: … }`), which wins over the colour of the
 * block around them: so a section's text colour is also written on its texts,
 * and links get theirs on the links themselves.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { parseDecls, printStyle } from '../css';
import { readAttr, setAttrs } from './attrs';
import { createMahBinding } from './binding';
import { T } from './convert';
import { virtualBinding } from './designRows';
import { contentOf } from './drag/kinds';

const COLOR = 'style:color';
const holds = (c: Component) => c.get('type') === T.box || c.get('type') === T.col;

/** The texts in a block, but not those of a block in it with a colour of its own. */
function textsIn(c: Component): Component[] {
  if (c.get('mahFrozen')) return [];
  if (c.get('type') === T.text) return [c];
  return c.components().models.flatMap((k: Component) => (holds(k) && readAttr(k, COLOR) ? [] : textsIn(k)));
}

/** The "Text" colour of a section, box or column: its own, and that of its texts that had no other. */
export function textColorBinding(editor: Editor, cmp: Component, b: Binding): Binding {
  if (!holds(cmp)) return b;
  /** What each had before a colour being picked was tried on it. */
  let before: { b: Binding; was: string }[] | undefined;
  const followers = () => {
    const own = b.get(COLOR).value;
    return textsIn(cmp)
      .map((t) => createMahBinding(editor, t))
      .map((t) => ({ b: t, was: t.get(COLOR).inherited ? '' : t.get(COLOR).value }))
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
    commit(values, from) {
      const list = before ?? followers();
      before = undefined;
      together(() => {
        b.commit(values, from);
        list.forEach((t) => t.b.commit(values, { [COLOR]: t.was }));
      });
    },
  };
}

/** New texts in a block with a text colour of its own take it. */
export function takeColorAround(list: Component[]): void {
  list.forEach((c) => {
    let around = c.parent();
    while (around && !(holds(around) && readAttr(around, COLOR))) around = around.parent();
    const color = around && readAttr(around, COLOR);
    color && textsIn(c).forEach((t) => readAttr(t, COLOR) || setAttrs(t, { [COLOR]: color }));
  });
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
