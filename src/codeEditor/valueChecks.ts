/**
 * Values that can't work in `.mah` code: `valign="sideways"`, `width="banana"`,
 * a choice a component doesn't have, and an attribute written twice. From
 * `mah/schema.ts` and the open project, like completions. Warnings with a fix
 * when the right value is clear. Pure.
 */
import { type AttrSpec, GLOBAL_ATTRS } from '../mah/schema';
import type { CompletionContext } from './completions';
import type { Diagnostic } from './diagnostics';
import { type SourceAttr, type SourceTag, sourceTags } from './sourceTags';
import { conditionalAttrs, meant, nameDiagnostics } from './tagActions';
import { specsOf } from './tagHelp';
import { unknownNames } from './unknownNames';

/** Velocity, a component's prop, an entity: what it becomes isn't known. */
const UNKNOWN = /[$#&]|\{\{/;
const DEVICES = ['desktop', 'tablet', 'mobile'];
const list = (values: string[]) => (values.length > 1 ? `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}` : values[0]);

interface Wrong {
  message: string;
  code: string;
  fix?: string;
}

/** One of a few words. */
function wordProblem(name: string, value: string, spec: AttrSpec): Wrong | null {
  const values = spec.values!;
  const takes = (v: string) => values.includes(v) || !!spec.also?.includes(v);
  // `ALIGN="Center"` is good HTML; `type="a"` and `"A"` are two things.
  if (takes(value) || takes(value.toLowerCase())) return null;
  const fix = meant(value, values);
  return { code: name === 'hide-on' ? 'mah/hide-on' : 'mah/attr-value', message: `${name} takes ${list(values)}, not "${value}"`, fix };
}

/** Devices, in any order: `desktop tablet`. */
function devicesProblem(name: string, value: string): Wrong | null {
  const words = value.split(/[\s,]+/).filter(Boolean);
  const wrong = words.find((w) => !DEVICES.includes(w.toLowerCase()));
  if (!wrong) return null;
  const right = words.map((w) => (DEVICES.includes(w.toLowerCase()) ? w : meant(w, DEVICES)));
  return { code: 'mah/attr-value', message: `${name} takes ${list(DEVICES)}, not "${wrong}"`, ...(right.every(Boolean) ? { fix: right.join(' ') } : {}) };
}

/** A number, with the units it can have. */
function sizeProblem(name: string, value: string, units: string[], plain: string): Wrong | null {
  if (/^\d*\.?\d+$/.test(value) || (units.length && new RegExp(`^\\d*\\.?\\d+(?:${units.join('|')})$`, 'i').test(value))) return null;
  // The rest of a row (`2fr`, `auto`) is the compiler's too.
  if (name === 'width' && /^(auto|\d*\.?\d+fr)$/i.test(value)) return null;
  const m = /^(\d*\.?\d+)\s*([a-z%]*)\s*;?$/i.exec(value);
  const unit = m && (!m[2] ? '' : units.find((u) => u === m[2].toLowerCase()) ?? (units.includes('px') && /^(p|x|xp|pxx|ppx|pz|ox|pixels?)$/i.test(m[2]) ? 'px' : undefined));
  const example = units.length ? units.map((u) => (u === '%' ? '50%' : `${plain}${u}`)).join(' or ') : plain;
  return { code: 'mah/attr-size', message: `${name} takes a number like ${example}, not "${value}"`, ...(m && unit !== undefined ? { fix: `${m[1]}${unit}` } : {}) };
}

function valueProblem(tag: SourceTag, name: string, value: string, spec: AttrSpec): Wrong | null {
  if (tag.name === 'row' && name === 'stack-on') return devicesProblem(name, value);
  if (spec.closed) return wordProblem(name, value, spec);
  if (spec.number) return sizeProblem(name, value, spec.number === 'count' ? [] : spec.number === 'px' ? ['px'] : ['px', '%'], spec.number === 'count' ? '2' : '200');
  if (spec.units) return sizeProblem(name, value, spec.units, '16');
  return null;
}

export function valueDiagnostics(src: string, ctx: CompletionContext, tags = sourceTags(src)): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const tag of tags) {
    if (tag.closing || !tag.attrs.length) continue;
    const comp = ctx.components?.find((c) => c.name === tag.name);
    const parent = tag.name === 'item' ? ctx.components?.find((c) => c.name === tag.parent?.name) : undefined;
    const props = comp?.props ?? parent?.lists.flatMap((l) => l.props);
    const { own } = specsOf(tag, ctx);
    const sure = !conditionalAttrs(src, tag);
    const seen = new Map<string, SourceAttr>();
    for (const a of tag.attrs) {
      const first = seen.get(a.name);
      if (first && sure) {
        // A component takes the last one it is given, HTML the first.
        const gone = comp || parent ? first : a;
        let from = gone.from;
        while (/\s/.test(src[from - 1])) from--;
        out.push({
          severity: 'warning', code: 'mah/duplicate-attr', source: '.mah', start: gone.from, end: gone.to, tagStart: tag.start,
          message: `${a.name} is set twice: only the ${gone === a ? 'first' : 'last'} counts`,
          fix: { title: `Remove this ${a.name}`, text: '', also: [{ start: from, end: gone.from, text: '' }] },
        });
        if (gone === a) continue;
      }
      seen.set(a.name, a);
      const value = a.value?.trim();
      if (!value || a.valueFrom === undefined || UNKNOWN.test(value)) continue;
      let wrong: Wrong | null = null;
      if (props) {
        const options = props.find((p) => p.name === a.name && p.kind === 'select');
        if (options?.options?.length && !options.options.includes(value) && options.default !== value)
          wrong = { code: 'mah/prop-value', message: `${a.name} of <${comp?.name ?? parent!.name}> is ${list(options.options)}, not "${value}"`, fix: meant(value, options.options) };
      } else {
        const spec = own[a.name] ?? GLOBAL_ATTRS[a.name];
        if (spec) wrong = valueProblem(tag, a.name, value, spec);
      }
      if (!wrong) continue;
      out.push({
        severity: 'warning', code: wrong.code, source: '.mah', start: a.valueFrom, end: a.valueTo!, tagStart: tag.start, message: `${wrong.message}${wrong.fix ? `. Did you mean ${wrong.fix}?` : ''}`,
        ...(wrong.fix ? { fix: { title: `Change to ${wrong.fix}`, text: wrong.fix } } : {}),
      });
    }
  }
  return out;
}

/** Everything about the tags of a file, read once. */
export function tagDiagnostics(src: string, ctx: CompletionContext): Diagnostic[] {
  const tags = sourceTags(src);
  return [...nameDiagnostics(src, ctx, tags), ...valueDiagnostics(src, ctx, tags), ...unknownNames(src, ctx, tags)];
}
