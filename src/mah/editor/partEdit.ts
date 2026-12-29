/**
 * A double click edits what it is on, the same way in every component: words
 * are typed in place (GrapesJS's own), a picture opens the picture pop-up, a
 * colour, link or choice opens its field beside it, and a repeated item leads
 * to its setting in the Design panel. What a part stands for comes from the
 * component's file (propOfPart.ts), so one's own components need nothing.
 */
import type { Component, Editor } from 'grapesjs';
import { cssUrls } from '../../core/cssUrl';
import { readAttr } from './attrs';
import { T } from './convert';
import { selectPart } from './deepSelect';
import { closest } from './drag/kinds';
import { openPartPopup, outerUse } from './partPopup';
import { placeOf, replaceBackground, replaceImage, replacePoster } from './pictureEdit';
import { evShowField, propsOfPart } from './propOfPart';
import { isMahActive } from './state';

type Drawn = Element & { __gjsv?: { model?: Component } };

function blockAt(target: EventTarget | null): Component | undefined {
  let el = target as Drawn | null;
  while (el && !el.__gjsv?.model) el = el.parentElement;
  return el?.__gjsv?.model;
}

const select = (editor: Editor, c: Component) => selectPart(editor, c) || editor.select(c);

/** What a double click on this block opens. True when that is all: a text goes on to be typed in. */
export function editPart(editor: Editor, cmp: Component | undefined): boolean {
  if (!cmp || editor.getEditing()) return false;
  // A word is part of its text.
  const text = closest(cmp, (c) => c.get('type') === T.text || c.get('type') === T.btn);
  const image = cmp.get('mahTag') === 'img' && !text;
  // A built-in block is drawn from its settings: of those only a video has a picture of its own.
  const drawn = closest(cmp, (c) => c.get('type') === T.prim);
  if (drawn) {
    if (drawn.get('mahTag') !== 'video') return false;
    select(editor, drawn);
    if (drawn.get('mahFrozen')) return false;
    replacePoster(editor, drawn);
    return true;
  }
  const part = text || cmp;
  const use = outerUse(part);
  if (use) {
    const [name] = propsOfPart(part, use);
    // A repeated item is drawn from its settings.
    if (name?.startsWith('each:')) {
      editor.select(use);
      editor.trigger(evShowField, name);
      return true;
    }
  }
  if (image) {
    select(editor, cmp);
    if (cmp.get('mahFrozen')) return false;
    replaceImage(editor, cmp);
    return true;
  }
  if (text) {
    openPartPopup(editor, text, placeOf(editor, text), { focus: false });
    return false;
  }
  if (cssUrls(String(readAttr(cmp, 'style:background-image') ?? '')).length) {
    select(editor, cmp);
    if (cmp.get('mahFrozen')) return false;
    replaceBackground(editor, cmp);
    return true;
  }
  if (!use || !openPartPopup(editor, cmp, placeOf(editor, cmp), { focus: true })) return false;
  return true;
}

export default function loadPartEdit(editor: Editor): void {
  const watched = new WeakSet<Document>();
  const watch = () => {
    const win = editor.Canvas?.getWindow?.();
    if (!win?.document || watched.has(win.document)) return;
    watched.add(win.document);
    // Before the text's own, which lets nothing through.
    const twice = (e: MouseEvent) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || !isMahActive(editor)) return;
      if (!editPart(editor, blockAt(e.target))) return;
      e.preventDefault();
      e.stopPropagation();
    };
    win.addEventListener('dblclick', twice, true);
  };
  editor.on('canvas:frame:load frame:load', watch);
  editor.onReady?.(watch);
}
