/**
 * Every setting as a command: on/off ones flip in place, choices and values
 * open a second list. The list is Settings' own (settings/schema), so a new
 * setting is here too. → on one opens it in Settings.
 */
import type { Editor } from 'grapesjs';
import { PaletteItem, PaletteStep } from '../../core/palette';
import { cmdSettings } from '../../core/contracts';
import { SETTINGS, Setting, isChanged, resetSetting, setSetting, valueText } from '../../settings/schema';
import { SETTINGS_SECTION_META } from '../../settings/sectionMeta';
import type { SettingsSectionId } from '../../settings/ui';
import { askStep } from '../steps';

type Reveal = (section: SettingsSectionId, setting?: string) => void;

export const settingId = (s: Setting) => `setting:${s.id}`;

function choices(editor: Editor, s: Setting): PaletteStep {
  const c = s.control;
  if (c.kind === 'choice') {
    const all = c.options.every((o) => o.color);
    return {
      title: s.label,
      items: () =>
        c.options.map((o) => ({
          id: `${settingId(s)}:${o.value}`,
          title: o.label,
          detail: o.title,
          icon: 'settings' as const,
          swatches: all ? [o.color!] : undefined,
          checked: String(s.get()) === o.value,
          value: String(s.def) === o.value ? 'Default' : undefined,
          run: () => setSetting(s, o.value, editor),
        })),
    };
  }
  const reset: PaletteItem[] = isChanged(s) ? [{ id: 'ask:reset', title: `Back to ${valueText(s, s.def)}`, detail: 'the default', icon: 'reset', run: () => resetSetting(s, editor) }] : [];
  if (c.kind === 'number')
    return askStep({
      title: s.label,
      now: valueText(s),
      placeholder: `${c.min} to ${c.max}${c.unit ? ` ${c.unit}` : ''}`,
      detail: c.zero ? `0 is ${c.zero.toLowerCase()}` : undefined,
      check: (t) => (t !== '' && Number.isFinite(Number(t)) && Number(t) >= c.min && Number(t) <= c.max ? '' : `A number from ${c.min} to ${c.max}`),
      run: (t) => setSetting(s, Number(t), editor),
      extra: [...(c.presets || []).map((o): PaletteItem => ({ id: `${settingId(s)}:${o.value}`, title: o.label, detail: o.title, icon: 'settings', checked: String(s.get()) === o.value, run: () => setSetting(s, Number(o.value), editor) })), ...reset],
    });
  const clear: PaletteItem[] = s.get() && !s.def ? [{ id: 'ask:clear', title: 'Clear it', icon: 'close', run: () => setSetting(s, '', editor) }] : [];
  return askStep({ title: s.label, now: valueText(s), placeholder: (c.kind === 'text' && c.placeholder) || 'New value', run: (t) => setSetting(s, t, editor), extra: s.def ? reset : clear });
}

/** `studio`: Studio is open, and its own commands hold these settings. */
export function settingCommands(editor: Editor, reveal: Reveal, studio: boolean): PaletteItem[] {
  const titles: Record<string, string> = {};
  SETTINGS_SECTION_META.forEach((s) => (titles[s.id] = s.title));
  return SETTINGS.filter((s) => !(studio && s.studioOwns)).map((s): PaletteItem => {
    const on = s.control.kind === 'toggle' ? !!s.get() : undefined;
    return {
      id: settingId(s),
      title: s.label,
      // "Dark theme" says enough; "Width" needs its group.
      detail: s.group === titles[s.section] ? undefined : s.group,
      category: `${titles[s.section]} settings`,
      icon: 'settings',
      keywords: `setting preference ${s.group} ${s.keywords || ''} ${s.hint || ''}`,
      value: valueText(s),
      checked: on,
      ...(on === undefined ? { step: () => choices(editor, s) } : { keep: true, run: () => setSetting(s, !s.get(), editor) }),
      actions: () => [
        { id: 'open', title: 'Open it in Settings', icon: 'settings', run: () => reveal(s.section, s.id) },
        ...(isChanged(s) ? [{ id: 'reset', title: `Back to the default: ${valueText(s, s.def)}`, icon: 'reset' as const, run: () => resetSetting(s, editor) }] : []),
      ],
    };
  });
}

/** Settings that are more than a value: they open on their row. */
const ROWS: { section: SettingsSectionId; row: string; title: string; keywords: string; workspace?: boolean }[] = [
  { section: 'general', row: 'authorName', title: 'Your name on versions', keywords: 'git author commit', workspace: true },
  { section: 'general', row: 'authorEmail', title: 'Your email on versions', keywords: 'git author commit', workspace: true },
  { section: 'general', row: 'vscodeFolder', title: 'Workspace folder path for VS Code', keywords: 'editor external', workspace: true },
  { section: 'sending', row: 'resendKey', title: 'Resend API key', keywords: 'send secret token' },
  { section: 'sending', row: 'resendSender', title: 'Sender address', keywords: 'resend from domain' },
  { section: 'sending', row: 'resendAllowed', title: 'Who may receive tests', keywords: 'resend allowed recipients' },
  { section: 'sending', row: 'addRecipient', title: 'Test recipients', keywords: 'addresses people send remembered' },
];

/** Settings' pages, and the rows above. */
export function settingPages(editor: Editor, reveal: Reveal): PaletteItem[] {
  return SETTINGS_SECTION_META.map(
    (s): PaletteItem => ({ id: `settings:${s.id}`, title: `Settings: ${s.title}`, category: 'Settings', icon: s.icon, keywords: `preferences options page ${s.keywords}`, run: () => reveal(s.id) }),
  ).concat(
    ROWS.filter((r) => !r.workspace || !!(editor as any).workspace?.state.workspace).map((r) => ({
      id: `row:${r.row}`,
      title: r.title,
      category: 'Settings',
      icon: 'settings' as const,
      keywords: `setting preference ${r.keywords}`,
      run: () => reveal(r.section, r.row),
    })),
  );
}

export const revealSetting =
  (editor: Editor): Reveal =>
  (section, setting) =>
    // force: Settings may be open already, and then it moves there.
    void editor.runCommand(cmdSettings, { section, setting, force: true });
