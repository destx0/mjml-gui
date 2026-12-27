/**
 * Pure `.mah` component attribute & inline-style helpers.
 * Leaf module shared by `binding.ts` and `responsive.ts` without cycles.
 */
import type { Component } from 'grapesjs';
import type { MahAttr } from '../ast';
import { readableValue } from '../attrText';
import { parseDecls, printStyle } from '../css';

export const STYLE_PREFIX = 'style:';

export const getAttrs = (cmp: Component): MahAttr[] =>
  ((cmp.get('mahAttrs') as MahAttr[]) || []).map((a) => ({ ...a }));

const readable = (value: string | null | undefined) => (typeof value === 'string' ? readableValue(value) : value);

/** What it says, not how it is written: `5&quot;` is `5"`. */
export function readAttr(cmp: Component, name: string): string | null | undefined {
  if (name.startsWith(STYLE_PREFIX)) {
    const prop = name.slice(STYLE_PREFIX.length);
    const style = readableValue(getAttrs(cmp).find((a) => a.name === 'style')?.value || '');
    const decl = parseDecls(style)
      .reverse()
      .find((d) => d.prop === prop);
    return decl?.value;
  }
  return readable(getAttrs(cmp).find((a) => a.name === name)?.value);
}

/**
 * Attributes with `values` applied: `''`/undefined removes, `null` writes a
 * bare attribute (`no-stack`). New attributes go last; existing ones keep
 * their place, so diffs stay small.
 */
export function withValues(attrs: MahAttr[], values: Record<string, string | null | undefined>): MahAttr[] {
  let next = attrs.map((a) => ({ ...a }));
  const styleEdits: Record<string, string> = {};
  Object.keys(values).forEach((name) => {
    const value = values[name];
    if (name.startsWith(STYLE_PREFIX)) {
      styleEdits[name.slice(STYLE_PREFIX.length)] = value ?? '';
      return;
    }
    const at = next.findIndex((a) => a.name === name);
    if (value === '' || value === undefined) {
      at >= 0 && next.splice(at, 1);
    } else if (at >= 0) next[at] = { name, value };
    else next.push({ name, value });
  });
  if (Object.keys(styleEdits).length) {
    const at = next.findIndex((a) => a.name === 'style');
    let decls = parseDecls(at >= 0 ? readableValue(next[at].value || '') : '');
    Object.keys(styleEdits).forEach((prop) => {
      const value = styleEdits[prop];
      const i = decls.findIndex((d) => d.prop === prop);
      if (!value) decls = decls.filter((d) => d.prop !== prop);
      else if (i >= 0) decls[i] = { ...decls[i], value };
      else decls.push({ prop, value, important: false });
    });
    const style = printStyle(decls);
    if (!style) next = next.filter((a) => a.name !== 'style');
    else if (at >= 0) next[at] = { name: 'style', value: style };
    else next.push({ name: 'style', value: style });
  }
  return next;
}

export function setAttrs(
  cmp: Component,
  values: Record<string, string | null | undefined>,
  opts: { avoidStore?: boolean } = {},
): void {
  cmp.set('mahAttrs', withValues(getAttrs(cmp), values), opts);
}
