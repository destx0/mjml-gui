/** Side by side only the variants themselves are kept: what may be put where. */
import type { Component, Editor } from 'grapesjs';
import { showHint } from '../../ui/hint';
import { isBoard } from '../variants';
import { T } from './convert';
import { getMahState } from './state';

export const onBoard = (editor: Editor) => isBoard(getMahState(editor)?.path || '');

/** Is what stands in `parent` a part of a component's file? Not what is put into its content area. */
export function inComponent(parent: Component | undefined): boolean {
  let given = 0;
  for (let p = parent; p; p = p.parent()) {
    if (p.get('type') === T.slot) given++;
    else if (p.get('type') === T.include && !given--) return true;
  }
  return false;
}

/** Would a block in `parent` be lost? */
export const losesBlocks = (editor: Editor, parent: Component | undefined): boolean => onBoard(editor) && !inComponent(parent);

export const sayOnlyVariants = () => showHint('Only the variants are kept here: put it inside one of them', { ms: 3500 });
