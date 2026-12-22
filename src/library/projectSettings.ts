/**
 * Editor settings a project carries in its `project.json`:
 *
 * - `conditions`: named show/hide conditions ("VIP customers" →
 *   `$lead.tier == "vip"`), offered on every block.
 * - `defaults`: how new blocks of a kind look (`btn` → its class, style and
 *   layout), taken from a block the user styled.
 */
import type { Editor } from 'grapesjs';
import { getLibraryActions } from './context';

export interface NamedCondition {
  name: string;
  /** What goes inside `#if(…)`. */
  code: string;
}

/** Attributes by name; `null` = bare (`no-stack`). */
export type BlockDefaults = Record<string, Record<string, string | null>>;

export interface ProjectSettings {
  conditions: NamedCondition[];
  defaults: BlockDefaults;
}

/** The conditions or block defaults changed. */
export const evProjectSettings = 'mah:project-settings';

const settings = new WeakMap<Editor, ProjectSettings>();

/** `#if($a)` or `$a` → `$a`. */
export function conditionCode(raw: string): string {
  const s = raw.trim();
  return /^#\{?if\}?\s*\(([\s\S]*)\)$/.exec(s)?.[1].trim() ?? s;
}

export function normalizeConditions(raw: unknown): NamedCondition[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
    .map((c) => ({ name: String(c.name ?? '').trim(), code: conditionCode(String(c.code ?? '')) }))
    .filter((c, i, all) => c.name && c.code && all.findIndex((x) => x.name === c.name) === i);
}

function normalizeDefaults(raw: unknown): BlockDefaults {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: BlockDefaults = {};
  Object.entries(raw as Record<string, unknown>).forEach(([tag, attrs]) => {
    if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) return;
    const kept = Object.entries(attrs as Record<string, unknown>).filter((e): e is [string, string | null] => e[1] === null || typeof e[1] === 'string');
    if (kept.length) out[tag] = Object.fromEntries(kept);
  });
  return out;
}

export const projectSettings = (editor: Editor): ProjectSettings => settings.get(editor) || { conditions: [], defaults: {} };

/** From `project.json`, as a project opens (or `null` as it closes). */
export function setProjectSettings(editor: Editor, meta: { conditions?: unknown; defaults?: unknown } | null): void {
  settings.set(editor, { conditions: normalizeConditions(meta?.conditions), defaults: normalizeDefaults(meta?.defaults) });
  editor.trigger(evProjectSettings);
}

export async function saveProjectSettings(editor: Editor, patch: Partial<ProjectSettings>): Promise<void> {
  settings.set(editor, { ...projectSettings(editor), ...patch });
  editor.trigger(evProjectSettings);
  await getLibraryActions(editor)?.saveProjectSettings?.({ ...patch });
}
