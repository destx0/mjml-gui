/**
 * "New ones: Look like this": the look of a block (class, inline style, layout
 * settings) becomes how new blocks of its kind come in from Elements.
 * Kept per project (`project.json` → `defaults`).
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../icons';
import { CLS, Field, h } from '../../inspector/fields';
import { projectSettings, saveProjectSettings } from '../../library/projectSettings';
import { parseDecls, printStyle } from '../css';
import { getAttrs, setAttrs } from './attrs';

/** What each kind is called ("Use for new …"). */
const KINDS: Record<string, string> = {
  btn: 'buttons', p: 'paragraphs', h1: 'H1 headings', h2: 'H2 headings', h3: 'H3 headings', h4: 'H4 headings', box: 'boxes', row: 'column rows', col: 'columns',
  img: 'images', hr: 'dividers', blockquote: 'quotes', table: 'data tables', ul: 'bulleted lists', ol: 'numbered lists', grid: 'grids', menu: 'menus', social: 'social rows',
};

/** Layout settings that are part of a block's look (never its content: links, pictures, text). */
const LOOK = new Set([
  'class', 'align', 'valign', 'gap', 'row-gap', 'mobile-cols', 'stack-reverse', 'full-at', 'hover-bg', 'hover-color', 'hover-border', 'stripe', 'lines', 'cell-padding', 'no-stack', 'stack-at', 'stack-on', 'tablet-at', 'fluid', 'size', 'item-padding', 'separator',
  'separator-color', 'link-color', 'layout', 'full-bleed', 'max-width',
]);
/** A picture belongs to its block, not to every new one. */
const CONTENT_STYLE = /^background(-image|-position|-size|-repeat)?$/;

const kindOf = (cmp: Component) => String(cmp.get('mahTag') || '');
export const hasBlockDefaults = (cmp: Component) => kindOf(cmp) in KINDS && !cmp.get('mahFrozen');

/** The look of a block, as attributes. */
export function lookOf(cmp: Component): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  getAttrs(cmp).forEach((a) => {
    if (a.name === 'style') {
      const style = printStyle(parseDecls(a.value || '').filter((d) => !CONTENT_STYLE.test(d.prop) || !/url\(/i.test(a.value || '')));
      if (style) out.style = style;
    } else if (LOOK.has(a.name) || (a.name === 'width' && kindOf(cmp) === 'btn')) out[a.name] = a.value;
  });
  return out;
}

/** `look` as edits: its style properties one by one, so the block's others stay. */
function editsOf(look: Record<string, string | null>): Record<string, string | null> {
  const values: Record<string, string | null> = {};
  Object.entries(look).forEach(([name, value]) => {
    if (name === 'style') parseDecls(value || '').forEach((d) => d.velocity || (values[`style:${d.prop}`] = d.value));
    else values[name] = value;
  });
  return values;
}

/** Elements whose own style is the point of them. */
const OWN_LOOK = /(?:spacer|row-icon)$/;

/** Give freshly inserted blocks (and what's in them) the project's look for their kind. Not those that were there (`isNew`): a card a button was dropped into. */
export function applyBlockDefaults(editor: Editor, added: Component | Component[], blockId: string, isNew: (c: Component) => boolean = () => true): void {
  const { defaults } = projectSettings(editor);
  if (!Object.keys(defaults).length || OWN_LOOK.test(blockId)) return;
  const visit = (c: Component) => {
    // A component's own drawing stays; its content areas are looked through.
    const look = !c.get('mahFrozen') && defaults[kindOf(c)];
    look && isNew(c) && setAttrs(c, editsOf(look));
    c.components().models.slice().forEach(visit);
  };
  (Array.isArray(added) ? added : [added]).forEach(visit);
}

/** "New ones: Look like this | Reset". */
export function blockDefaultsField(editor: Editor, cmp: Component): Field {
  const kind = kindOf(cmp);
  const el = h('div', { class: `${CLS}-new`, 'data-attr': 'mah:defaults' });
  const btn = (icon: 'check' | 'reset', label: string, title: string, run: () => void) => {
    const b = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title }, `${uiIcon(icon)}<span>${label}</span>`);
    b.addEventListener('click', run);
    el.appendChild(b);
    return b;
  };
  const use = btn('check', 'Look like this', `New ${KINDS[kind]} come in with this one’s class, style and layout`, () => save(lookOf(cmp)));
  const reset = btn('reset', 'Reset', `New ${KINDS[kind]} come in plain again`, () => save(undefined));
  const save = async (look: Record<string, string | null> | undefined) => {
    const defaults = { ...projectSettings(editor).defaults };
    if (look && Object.keys(look).length) defaults[kind] = look;
    else delete defaults[kind];
    await saveProjectSettings(editor, { defaults });
    update();
  };
  const update = () => {
    const current = projectSettings(editor).defaults[kind];
    const same = !!current && JSON.stringify(Object.entries(current).sort()) === JSON.stringify(Object.entries(lookOf(cmp)).sort());
    use.disabled = same;
    use.querySelector('span')!.textContent = same ? 'Look like this one' : 'Look like this';
    reset.hidden = !current;
  };
  update();
  return { el, update };
}

export const blockKindLabel = (cmp: Component) => KINDS[kindOf(cmp)] || '';
