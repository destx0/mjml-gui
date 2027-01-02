/**
 * Rows on the canvas: flexboxes, where the email has tables (`../columns.ts`).
 * The same columns and the same space between them, and a hidden one takes its
 * space along on every device.
 */
import { MahAttr } from '../ast';
import { CssItem } from '../css';
import { RowInfo, widthOf } from '../lower';

/** What its rules depend on. */
export const rowKey = (r: RowInfo): string => [r.gap, r.under ? 'u' : 'b', ...r.steps.map((s) => `${s.bp}${s.under ? 'u' : 'b'}`), ...(r.reverseAt ? ['r'] : [])].join('-');

/** A column's width among the others of its row, as variables for `rowRules`. */
export function colShare(own: MahAttr[], all: MahAttr[][], { gap, under }: RowInfo, auto: boolean): string {
  const num = (w: string | null, unit: RegExp) => (w && unit.test(w) ? parseFloat(w) : undefined);
  const px = (a: MahAttr[]) => num(widthOf(a), /^[\d.]+$/);
  const pct = (a: MahAttr[]) => num(widthOf(a), /^[\d.]+%$/);
  const sum = (of: (a: MahAttr[]) => number | undefined) => all.reduce((s, a) => s + (of(a) ?? 0), 0);
  const free = all.filter((a) => px(a) === undefined && pct(a) === undefined).length;
  const fixed = gap * (all.length - 1) + sum(px);
  const [mine, share] = [px(own), pct(own)];
  const say = (width: string, flex: string, box = 'border-box') => `--mah-w:${width};--mah-f:${flex};--mah-b:${box};box-sizing:${under ? 'border-box' : box}`;
  if (mine !== undefined) return say(`${mine}px`, auto ? '0 1 auto' : free || sum(pct) ? '0 0 auto' : `${mine} 1 auto`, 'content-box');
  if (auto) return say(share === undefined ? 'auto' : `${share}%`, '0 1 auto');
  if (share !== undefined) return free ? say(`${share}%`, '0 1 auto') : say(`calc((100% - ${fixed}px) * ${Number((share / (sum(pct) || 1)).toFixed(5))})`, `${share} 1 auto`);
  return say(`calc((${Number((100 - sum(pct)).toFixed(4))}% - ${fixed}px) / ${free})`, '1 1 auto');
}

/** The rules of every row with the same settings. */
export function rowRules(info: RowInfo): CssItem[] {
  const row = `[data-mah-cols="${rowKey(info)}"] > tbody > tr`;
  const rules = (under: boolean, important: boolean): CssItem[] => {
    const decls = (of: Record<string, string>) => Object.entries(of).map(([prop, value]) => ({ prop, value, important }));
    // (`box-sizing` is on the cell too: GrapesJS sets its own for everything.)
    const cell = under ? { width: '100%', 'max-width': '100%', flex: 'none', 'box-sizing': 'border-box' } : { width: 'var(--mah-w)', 'max-width': 'none', flex: 'var(--mah-f)', 'box-sizing': 'var(--mah-b)' };
    return [
      { type: 'rule', selector: row, decls: decls({ 'flex-direction': under ? (info.reverseAt ? 'column-reverse' : 'column') : 'row' }) },
      { type: 'rule', selector: `:where(${row} > td)`, decls: decls(cell) },
    ];
  };
  return [
    // (As wide as its place, whatever is in it; an auto-width row has no width.)
    { type: 'rule', selector: `[data-mah-cols="${rowKey(info)}"][width]`, decls: [{ prop: 'table-layout', value: 'fixed', important: false }] },
    { type: 'rule', selector: row, decls: [{ prop: 'display', value: 'flex', important: false }, { prop: 'gap', value: `${info.gap}px`, important: false }] },
    ...rules(info.under, false),
    ...info.steps.map(({ bp, under }): CssItem => ({ type: 'at', name: 'media', prelude: `(max-width: ${bp}px)`, rules: rules(under, true) })),
  ];
}
