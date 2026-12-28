/**
 * A setting as data: its name, where it shows, its control, and how it is
 * read and written. The Settings page draws them, and the command palette
 * lists them (every setting there is, with nothing to keep in step).
 */
import type { Editor } from 'grapesjs';
import { AppPreferences, PREF_FIELDS, PrefKey, appPreferences } from '../preferences';
import type { SettingsSectionId } from '../ui';

export type SettingValue = boolean | number | string;

export interface SettingOption {
  value: string;
  label: string;
  title?: string;
  /** Shown as a round swatch of this colour (when every option has one). */
  color?: string;
}

export type SettingControl =
  | { kind: 'toggle' }
  /** Shown as a segmented control; as a select with `list` (many or long choices). */
  | { kind: 'choice'; options: SettingOption[]; list?: boolean }
  | { kind: 'number'; min: number; max: number; step?: number; unit?: string; /** What 0 says instead ("Off"). */ zero?: string; /** Named values, one press each. */ presets?: SettingOption[] }
  | { kind: 'text'; placeholder?: string; mono?: boolean; type?: 'text' | 'email' | 'url' };

export interface Setting {
  id: string;
  section: SettingsSectionId;
  group: string;
  label: string;
  /** One short line under the label. */
  hint?: string;
  /** The longer story, as a tooltip. */
  tip?: string;
  keywords?: string;
  /** The control's accessible name, when the label alone isn't enough. */
  aria?: string;
  control: SettingControl;
  def: SettingValue;
  get: () => SettingValue;
  set: (value: SettingValue, editor?: Editor) => void;
  /** Only does something while this says so (greyed otherwise). */
  live?: () => boolean;
  /** Studio's own controls change this while it is open: the palette lists those instead. */
  studioOwns?: boolean;
}

type Spec = Omit<Setting, 'section' | 'group' | 'id' | 'def' | 'get' | 'set' | 'control'> & { control?: SettingControl };

/** A setting kept in the app preferences: its default and range come from there. */
export function fromPref(key: PrefKey, spec: Spec & { options?: Record<string, string> | SettingOption[]; unit?: string; step?: number; zero?: string; presets?: SettingOption[]; placeholder?: string; mono?: boolean; type?: 'text' | 'email' | 'url'; list?: boolean }): Omit<Setting, 'section' | 'group'> {
  const field = PREF_FIELDS[key];
  const { options, unit, step, zero, presets, placeholder, mono, type, list, ...rest } = spec;
  const control: SettingControl =
    rest.control ||
    (field.kind === 'bool'
      ? { kind: 'toggle' }
      : field.kind === 'num' && !options
        ? { kind: 'number', min: field.min, max: field.max, step: step ?? (field.digits ? Math.pow(10, -field.digits) : 1), unit, zero, presets }
        : field.kind === 'text' && !options
          ? { kind: 'text', placeholder, mono, type }
          : { kind: 'choice', options: optionsOf(options || {}), list });
  // A number offered as a few choices reads and writes as text.
  const asText = field.kind === 'num' && control.kind === 'choice';
  return {
    id: key,
    ...rest,
    control,
    def: asText ? String(field.def) : field.def,
    get: () => (asText ? String(appPreferences.get()[key]) : appPreferences.get()[key]),
    set: (v) => void appPreferences.set({ [key]: asText ? Number(v) : v } as Partial<AppPreferences>),
  };
}

export const optionsOf = (o: Record<string, string> | SettingOption[]): SettingOption[] => (Array.isArray(o) ? o : Object.keys(o).map((value) => ({ value, label: o[value] })));

/** A section's settings, group by group, in the order they show. */
export const section = (id: SettingsSectionId, groups: Record<string, Omit<Setting, 'section' | 'group'>[]>): Setting[] =>
  Object.keys(groups).reduce<Setting[]>((all, group) => all.concat(groups[group].map((s) => ({ ...s, section: id, group }))), []);

/** The value as people read it: On, 12 px, Relative… */
export function valueText(s: Setting, v: SettingValue = s.get()): string {
  const c = s.control;
  if (c.kind === 'toggle') return v ? 'On' : 'Off';
  if (c.kind === 'choice') return c.options.filter((o) => o.value === String(v))[0]?.label ?? String(v);
  if (c.kind === 'number') return v === 0 && c.zero ? c.zero : `${v}${c.unit ? ` ${c.unit}` : ''}`;
  return String(v) || 'Not set';
}

