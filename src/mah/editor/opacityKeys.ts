/** The number keys set how solid the selected blocks are, as in Figma: 5 is 50%, 0 is 100%, 4 then 5 quickly is 45%. */
import type { Component, Editor } from 'grapesjs';
import { severalBinding } from '../../inspector/several';
import { showHint } from '../../ui/hint';
import { createMahBinding } from './binding';
import { OPACITY, opacityBinding } from './opacity';
import { styled } from './severalSections';
import { isMahActive } from './state';

/** Two digits typed this close together are one number. */
const TOGETHER_MS = 600;

export default function loadOpacityKeys(editor: Editor): void {
  let last: { digit: string; at: number; of: Component[] } | undefined;
  const press = (digit: string) => {
    if (!isMahActive(editor)) return;
    const of = styled(editor.getSelectedAll() as Component[]);
    if (!of.length) return;
    const second = last && Date.now() - last.at < TOGETHER_MS && last.of.length === of.length && last.of.every((c, i) => c === of[i]);
    const percent = second ? Number(last!.digit + digit) : digit === '0' ? 100 : Number(digit) * 10;
    last = second ? undefined : { digit, at: Date.now(), of };
    const b = severalBinding(of.map((c) => opacityBinding(createMahBinding(editor, c))));
    const set = () => b.set({ [OPACITY]: `${percent}%` });
    // The second digit belongs to the first: one step to undo.
    second ? editor.UndoManager.extend(set) : set();
    showHint(`Opacity ${percent}%`);
  };
  editor.Keymaps?.add?.('mah:opacity', Array.from('0123456789').join(', '), (_ed: Editor, _s: unknown, o?: { event?: KeyboardEvent; h?: { shortcut: string } }) => press(o?.h?.shortcut ?? ''));
}

