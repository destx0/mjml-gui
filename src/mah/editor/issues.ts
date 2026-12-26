/**
 * Problems tied to one block on the canvas (an image without alt text, a
 * button that goes nowhere, an empty column…), with a one-click fix where
 * there's an obvious one. The canvas marks each block (see overlay.ts) and
 * the Export checks list them; rules a project turned off are skipped.
 */
import type { Component, Editor } from 'grapesjs';
import { contrastRatio } from '../color';
import { parseDecls } from '../css';
import { isRuleOff } from '../../compat/lintConfig';
import { readAttr, setAttrs } from './attrs';
import { T } from './convert';
import { directiveKind } from './directives';
import { setDirectiveCode } from './logic';
import { missingOf } from './newImages';
import { isMahActive } from './state';
import { compareFlags, textFlags } from './textFlags';

export interface BlockIssue {
  cmp: Component;
  rule: string;
  level: 'warn' | 'info';
  text: string;
  fix?: { label: string; run: () => void };
}

/** What each block rule is called in the rules list. */
export const BLOCK_RULES: Record<string, string> = {
  'alt-missing': 'Images without alt text',
  'image-size': 'Images without a source, width or height',
  'link-empty': 'Links and buttons that go nowhere',
  'link-http': 'Plain http:// links',
  'vague-link': 'Vague link text (“click here”)',
  'link-noopener': 'New-tab links without rel="noopener"',
  'empty-block': 'Empty sections, boxes and columns',
  'nested-vml': 'Background images inside background images (Outlook)',
  contrast: 'Text contrast below WCAG AA',
  'alt-filename': 'File name used as alt text',
  'text-flag': '#if on a flag that is text (“false” counts as true)',
};

const VAGUE = /^(click here|here|click|read more|more|learn more|link|this link|find out more|more info|details)[.!…→>»\s]*$/i;

const styleOf = (c: Component) => parseDecls(String(readAttr(c, 'style') || ''));
const last = (c: Component, prop: string) => styleOf(c).filter((d) => d.prop === prop).pop()?.value;
const textOf = (c: Component) => {
  const el = c.getEl?.() as HTMLElement | undefined;
  return (el?.textContent || String(c.get('content') || '')).replace(/\s+/g, ' ').trim();
};
const hasBgImage = (c: Component) => /url\(/i.test(`${last(c, 'background-image') || ''} ${last(c, 'background') || ''}`);
const bgOf = (c: Component) => {
  const v = last(c, 'background-color') || last(c, 'background');
  return v && !/url\(/i.test(v) ? v.split(/\s+/)[0] : undefined;
};

/** The colour behind a block (its own, or the nearest ancestor's inline fill). */
function backdrop(c: Component): string | undefined {
  for (let p: Component | undefined = c; p; p = p.parent()) {
    if (hasBgImage(p)) return undefined;
    const bg = bgOf(p);
    if (bg) return bg;
  }
  return undefined;
}

/** Every block-level problem on the canvas. */
export function blockIssues(editor: Editor): BlockIssue[] {
  const out: BlockIssue[] = [];
  const wrapper = editor.getWrapper();
  if (!wrapper || !isMahActive(editor)) return out;
  const add = (i: BlockIssue) => !isRuleOff(editor, i.rule) && out.push(i);
  let isText: ((path: string) => boolean) | undefined;
  wrapper.onAll((cmp) => {
    if (cmp.get('mahFrozen')) return;
    const type = String(cmp.get('type') || '');
    if (type === T.directive) {
      const code = String(cmp.get('mahValue') || '').trim();
      if (!['if', 'elseif'].includes(directiveKind(code))) return;
      const m = /^(#\{?\w+\}?\s*\()([\s\S]*)\)$/.exec(code);
      const safe = m && compareFlags(m[2], (isText ||= textFlags(editor)));
      if (m && safe !== m[2]) add({ cmp, rule: 'text-flag', level: 'warn', text: 'The text "false" counts as true here: compare it', fix: { label: 'Use .equalsIgnoreCase()', run: () => setDirectiveCode(cmp, `${m[1]}${safe})`) } });
      return;
    }
    const tag = String(cmp.get('mahTag') || '');
    if (!tag) return;
    if (tag === 'img') {
      const missing = missingOf(editor, cmp);
      if (Object.keys(missing).length) {
        const what = ['src', 'width', 'height'].filter((a) => missing[a]).map((a) => (a === 'src' ? 'picture' : a)).join(', ').replace(/, (\w+)$/, ' or $1');
        add({ cmp, rule: 'image-size', level: 'info', text: `Image has no ${what}: mail clients differ in how they show it`, fix: { label: 'Fill in', run: () => setAttrs(cmp, missingOf(editor, cmp)) } });
      }
      const alt = readAttr(cmp, 'alt');
      if (alt === undefined) {
        add({
          cmp,
          rule: 'alt-missing',
          level: 'info',
          text: 'No alt text',
          fix: { label: 'Decorative', run: () => setAttrs(cmp, { alt: null, role: 'presentation' }) },
        });
      } else if (alt !== null && (/\.(png|jpe?g|gif|webp|svg)$/i.test(alt.trim()) || /^(img|image|dsc|pxl|photo|screenshot)[-_ ]?\d+/i.test(alt.trim()))) {
        add({ cmp, rule: 'alt-filename', level: 'warn', text: `Alt text is a file name (${alt})` });
      } else if (!(alt ?? '').trim() && readAttr(cmp, 'role') !== 'presentation' && cmp.parent()?.get('mahTag') === 'a') {
        add({ cmp, rule: 'alt-missing', level: 'warn', text: 'A linked image needs alt text: it is the link’s name' });
      }
    }
    if (tag === 'btn' || tag === 'a') {
      const href = String(readAttr(cmp, 'href') ?? '');
      if (/^\s*#?\s*$/.test(href) || /^https?:\/\/\s*$/.test(href)) add({ cmp, rule: 'link-empty', level: 'warn', text: tag === 'btn' ? 'Button links to nowhere' : 'Link to nowhere' });
      else if (/^http:\/\//i.test(href.trim())) {
        add({ cmp, rule: 'link-http', level: 'warn', text: 'http:// link', fix: { label: 'Use https', run: () => setAttrs(cmp, { href: href.trim().replace(/^http:/i, 'https:') }) } });
      }
      const text = textOf(cmp);
      if (text && VAGUE.test(text)) add({ cmp, rule: 'vague-link', level: 'info', text: `“${text}” doesn’t say where it goes` });
      if (readAttr(cmp, 'target') === '_blank' && !/noopener|noreferrer/.test(String(readAttr(cmp, 'rel') || ''))) {
        const rel = String(readAttr(cmp, 'rel') || '').trim();
        add({ cmp, rule: 'link-noopener', level: 'info', text: 'New tab without rel="noopener"', fix: { label: 'Add rel', run: () => setAttrs(cmp, { rel: `${rel} noopener`.trim() }) } });
      }
    }
    if (type === T.box || type === T.col) {
      const live = cmp.components().models.filter((c: Component) => !c.get('mahFrozen'));
      if (!live.length) add({ cmp, rule: 'empty-block', level: 'info', text: `Empty ${tag === 'col' ? 'column' : tag}`, fix: { label: 'Remove', run: () => cmp.remove() } });
      if (hasBgImage(cmp)) {
        for (let p = cmp.parent(); p; p = p.parent()) {
          if (hasBgImage(p)) {
            add({ cmp, rule: 'nested-vml', level: 'warn', text: 'Background image inside another: Outlook breaks it' });
            break;
          }
        }
      }
    }
    if (type === T.btn || type === T.text) {
      const color = last(cmp, 'color');
      const bg = type === T.btn ? bgOf(cmp) ?? backdrop(cmp.parent()!) : backdrop(cmp);
      const ratio = color && bg ? contrastRatio(color, bg) : undefined;
      const size = parseFloat(last(cmp, 'font-size') || '16');
      const bold = /bold|[6-9]00/.test(last(cmp, 'font-weight') || (/^h[1-3]$/.test(tag) ? 'bold' : ''));
      const min = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      if (ratio !== undefined && ratio < min) add({ cmp, rule: 'contrast', level: 'warn', text: `Contrast ${ratio.toFixed(1)}:1 (needs ${min}:1)` });
    }
  });
  return out;
}
