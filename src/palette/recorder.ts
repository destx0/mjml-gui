/**
 * "Press the new shortcut": a small dialog that listens for the next chord,
 * says who has it already, and saves it. From the palette (Alt+Enter) and
 * Settings → Keyboard shortcuts.
 */
import { el } from '../core/dom';
import { dialog, toast, W } from '../workspace/ui/kit';
import { commandInfo } from './catalog';
import { assign, clashes, resetKeys } from './clash';
import { chordKeys, chordOf, chordText, isReserved, isTextEdit, isTyping, keysFor, normalChord, setKeys } from './keys';

let listening = false;
/** The app's own shortcuts rest meanwhile. */
export const isRecording = () => listening;

const quote = (names: string[]) => names.map((n) => `“${n}”`).join(' and ');

/** Back to the shortcut it comes with; says so when another command had it by now. */
export function restoreKeys(id: string, defaults?: string[]): void {
  const lost = resetKeys(id, defaults);
  if (lost.length) toast(`Taken back from ${quote(lost.map((c) => c.title))}.`, { kind: 'done' });
}

export async function recordKeys(cmd: { id: string; title: string; keys?: string[] }): Promise<void> {
  if (listening) return;
  const info = commandInfo(cmd.id);
  if (info?.fixed) return toast(`“${cmd.title}” keeps its shortcut.`);
  const defaults = (info?.keys || cmd.keys || []).map(normalChord);
  const now = keysFor(cmd.id, defaults);
  let chord = '';
  let bad = false;

  const keys = el('div', { style: 'display:flex;gap:6px;align-items:center;justify-content:center;min-height:64px' });
  const note = el('p', { class: `${W}-hint`, role: 'status', style: 'min-height:2.6em;text-align:center;margin:0' });
  const paint = () => {
    const show = chord || now[0] || '';
    keys.innerHTML = '';
    if (!show) keys.append(el('span', { class: `${W}-hint` }, 'No shortcut yet'));
    else
      chordKeys(show).forEach((k) =>
        keys.append(
          el(
            'kbd',
            {
              style: `display:grid;place-items:center;min-width:34px;height:34px;padding:0 10px;border-radius:var(--ds-r-pop);font:500 15px/1 inherit;background:var(--mj-raised-2,rgb(128 128 128/.16));color:inherit;opacity:${chord ? 1 : 0.55}`,
            },
            k,
          ),
        ),
      );
    const others = chord ? clashes(cmd.id, chord) : [];
    const kept = others.filter((c) => c.fixed);
    const editing = isTextEdit(chord) && !defaults.includes(chord);
    bad = !!chord && (isReserved(chord) || editing || kept.length > 0);
    note.textContent = !chord
      ? 'Press the new shortcut'
      : isReserved(chord)
        ? `The browser keeps ${chordText(chord)} for itself. Press another one.`
        : editing
          ? `${chordText(chord)} is for editing text. Press another one.`
          : kept.length
            ? `${chordText(chord)} always belongs to ${quote(kept.map((c) => c.title))}. Press another one.`
            : others.length
              ? `Now on ${quote(others.map((c) => c.title))}. Saving takes it from there.`
              : isTyping(chord)
                ? 'Works while you aren’t typing in a field.'
                : '';
  };
  paint();

  const onKey = (e: KeyboardEvent) => {
    const got = chordOf(e);
    // Esc cancels, Enter saves, Tab moves to the buttons.
    if (got === 'Esc' || got === 'Tab' || got === 'Shift+Tab') return;
    if (got === 'Enter' && (e.target as Element | null)?.tagName === 'BUTTON') return;
    if (got === 'Enter' && chord && !bad) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!got || got === 'Enter') return;
    chord = got;
    paint();
  };
  listening = true;
  window.addEventListener('keydown', onKey, true);
  let answer = '';
  try {
    answer = await dialog({
      title: `Shortcut for “${cmd.title}”`,
      body: el('div', { class: `${W}-form` }, keys, note),
      buttons: [
        { label: 'Cancel', value: '' },
        ...(now.length ? [{ label: 'No shortcut', value: 'none' }] : []),
        ...(now.join() !== defaults.join() ? [{ label: defaults.length ? `Back to ${chordText(defaults[0])}` : 'Back to the default', value: 'reset' }] : []),
        { label: 'Save', value: 'ok', primary: true },
      ],
      // Nothing to type into: the keys go to the dialog.
      onOpen: (root) => setTimeout(() => root.querySelector<HTMLElement>(`.${W}-btn-primary`)?.blur(), 0),
    });
  } finally {
    listening = false;
    window.removeEventListener('keydown', onKey, true);
  }
  if (answer === 'none') setKeys(cmd.id, [], defaults, cmd.title);
  else if (answer === 'reset') restoreKeys(cmd.id, defaults);
  else if (answer === 'ok' && chord && !bad) assign(cmd.id, chord, defaults, cmd.title);
}
