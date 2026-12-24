/**
 * Flags that are text in the data: `"true"` and `"false"`, as XML and Marketo
 * give them. To Velocity any text is true, `"false"` too, so `#if($flag)`
 * always shows: they are compared, `$flag.equalsIgnoreCase("true")`.
 */
import type { Editor } from 'grapesjs';
import { getTemplateDataStore } from '../../templating';
import { parseScenarios, withDerived } from '../../templating/scenarios';
import { templateSource } from './source';
import { getMahState } from './state';

type Kind = 'text' | 'bool' | 'other';
interface Known {
  text: string | null;
  kinds: Map<string, Kind>;
}
const known = new WeakMap<Editor, Known>();

const isFlagText = (v: unknown) => typeof v === 'string' && /^\s*(true|false)\s*$/i.test(v);
/** Named like a flag (as `scaffoldData` has it). */
const FLAG_NAME = /^(is|if|has|show|can|should|was|did)(?=[A-Z_])/;
const COMPARED = /\$!?\{?([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*?)\}?(?:\.equals(?:IgnoreCase)?\(\s*|\s*[!=]=\s*)["'](?:true|false)["']/gi;

function kindsOf(text: string | null): Map<string, Kind> {
  const out = new Map<string, Kind>();
  const read = (data: unknown, prefix: string): void => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    Object.entries(data).forEach(([key, v]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (v && typeof v === 'object') return read(v, path);
      const kind: Kind = isFlagText(v) ? 'text' : typeof v === 'boolean' ? 'bool' : 'other';
      // Text in one case is enough. Empty in another says nothing.
      if (kind === 'text' || !out.has(path) || (out.get(path) === 'other' && kind === 'bool')) out.set(path, kind);
    });
  };
  const scenarios = parseScenarios(text);
  scenarios?.list.forEach(({ data }) => read(withDerived(scenarios, data), ''));
  return out;
}

/** Read the test data again, when it changed. */
export async function refreshTextFlags(editor: Editor): Promise<void> {
  const text = await getTemplateDataStore(editor)
    .load()
    .catch(() => null);
  if (known.has(editor) && known.get(editor)!.text === text) return;
  known.set(editor, { text, kinds: kindsOf(text) });
}

/** Tells whether a variable is such a flag: by the test data, else by how the project already asks for it. */
export function textFlags(editor: Editor): (path: string) => boolean {
  const kinds = known.get(editor)?.kinds;
  let email = '';
  try {
    email = templateSource(editor);
  } catch {
    // Nothing open yet.
  }
  const state = getMahState(editor);
  const others = Object.entries(state?.files || {}).flatMap(([path, src]) => (path !== state!.path && /\.(mah|vm|html)$/.test(path) ? [src] : []));
  const asked = new Set(Array.from([email, ...others].join('\n').matchAll(COMPARED), (m) => m[1]));
  return (path) => {
    const kind = kinds?.get(path);
    if (kind === 'text' || asked.has(path)) return true;
    // Not in the data: as the project's other flags are.
    return !kind && asked.size > 0 && FLAG_NAME.test(path.slice(path.lastIndexOf('.') + 1));
  };
}

const TERM = /"[^"]*"|'[^']*'|(!\s*)?(\$!?(?:\{([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)\}|([A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*)))/g;

/** The condition with its bare text flags compared: `$a && !$b` → `$a.equalsIgnoreCase("true") && $b.equalsIgnoreCase("false")`. */
export function compareFlags(condition: string, isText: (path: string) => boolean): string {
  return condition.replace(TERM, (all: string, not: string | undefined, ref: string | undefined, braced: string | undefined, plain: string | undefined, at: number) => {
    const path = braced ?? plain;
    if (!ref || !path || !isText(path)) return all;
    // Compared, calculated with, called on, or handed to a method: not asked by itself.
    if (/^\s*(?:[=!<>]=|[<>+\-*/%])|^[.([]/.test(condition.slice(at + all.length))) return all;
    if (/(?:[=<>+\-*/%,]|[\w}]\()\s*$/.test(condition.slice(0, at))) return all;
    return `${ref}.equalsIgnoreCase("${not ? 'false' : 'true'}")`;
  });
}
