/**
 * DevTools' Elements and Styles on the canvas: what is selected there is
 * picked here and the other way round, and edits go into the components
 * (`writer.ts`). Rules of the stylesheets are shown, to be changed in the code.
 */
import type { Component, Editor } from 'grapesjs';
import { type BridgeTarget, createCdpBridge } from '../../../htmlTools/devtools/cdpBridge';
import { createDevToolsFrontend } from '../../../htmlTools/devtools/frontend';
import { loadChobitsu } from '../../../htmlTools/devtools/iframeBridge';
import { toast } from '../../../workspace/ui/kit';
import { blockOf, createCanvasWriter } from './writer';

export interface CanvasInspector {
  start(): void;
  stop(): void;
  /** The next click on the canvas picks what is under it. */
  pick(on: boolean): void;
  dispose(): void;
}

export function createCanvasInspector(editor: Editor, panel: HTMLElement, onPicked: () => void): CanvasInspector {
  let on = false;
  let target: BridgeTarget | null = null;
  let timer = 0;
  /** The selection being made comes from Elements. */
  let choosing = false;
  let picking = false;
  /** What Elements is meant to have: picked there, or followed from the canvas. */
  let held: Element | null = null;

  const front = createDevToolsFrontend(panel, (raw) => bridge.fromFrontend(raw), { bare: true, quiet: true });
  const bridge = createCdpBridge(
    {
      source: () => '',
      applyEdits: () => false,
      reveal: () => undefined,
      notify: (text) => toast(text),
      userSelecting: front.recentlyUsed,
      highlighting: front.hovered,
      selected: (_rec, el, clicked) => {
        if (clicked || front.recentlyUsed()) {
          held = el;
          if (!clicked) choose(blockOf(el));
          return;
        }
        // DevTools' own choice: what is next to an element that went (redrawn as another tag, deleted and back), or <body> as it starts.
        const at = held;
        if (!at?.isConnected) follow();
        else if (el !== at && !at.contains(el)) setTimeout(() => on && held === at && at.isConnected && bridge.select(at));
      },
      picked: (el) => {
        pick(false);
        onPicked();
        choose(blockOf(el));
      },
      // DevTools turns it off as it starts: the arrow says when.
      inspecting: (now) => {
        if (!now && picking && !setting) setTimeout(() => picking && setMode(true));
      },
      writer: createCanvasWriter(editor),
    },
    { toFrontend: front.send, resetFrontend: front.reset },
  );

  /** Picked in Elements: selected on the canvas. A part of a component is free once the component is selected. */
  const choose = (c: Component | null) => {
    if (!c || c === editor.getSelected()) return;
    choosing = true;
    if (c.get('mahFrozen')) editor.select(c, { useValid: true } as never);
    if (!c.get('mahFrozen') && c.get('selectable') !== false) editor.select(c);
    choosing = false;
  };

  /** Selected on the canvas: picked in Elements. While DevTools loads it picks `<body>` by itself, so more than once. */
  const follow = (tries = 1) => {
    clearTimeout(timer);
    const step = (left: number) => {
      const c = editor.getSelected();
      const el = c?.getEl();
      if (!on || !bridge.target() || !el?.isConnected || (tries > 1 && front.recentlyUsed())) return;
      const at = bridge.frontSelection();
      // On a word of the selected text is on the text.
      if (!at || !el.contains(at) || blockOf(at) !== blockOf(el)) {
        held = el;
        bridge.select(el);
      }
      if (left > 1) timer = window.setTimeout(() => step(left - 1), 400);
    };
    timer = window.setTimeout(() => step(tries), 30);
  };
  const onSelect = () => on && !choosing && follow();

  /** We are the one turning inspect mode on or off. */
  let setting = false;
  const setMode = (now: boolean) => {
    setting = true;
    bridge.setInspectMode(now);
    setting = false;
  };
  const pick = (now: boolean) => {
    if (now === picking) return;
    picking = now;
    setMode(now);
    if (!now) bridge.hideHighlight();
  };

  const attach = async () => {
    const frame = editor.Canvas.getFrameEl();
    const chobitsu = frame && (await loadChobitsu(frame));
    const [win, doc] = [frame?.contentWindow, frame?.contentDocument];
    if (!on || !chobitsu || !win || !doc) return;
    if (target?.doc !== doc) target = { win, doc, chobitsu, index: null };
    bridge.attach(target);
    // The arrow was pressed before the canvas could be inspected.
    if (picking) setMode(true);
    follow(12);
  };
  const onFrame = () => on && void attach();
  editor.on('component:selected', onSelect);
  editor.on('canvas:frame:load', onFrame);

  const stop = () => {
    if (!on) return;
    pick(false);
    on = false;
    clearTimeout(timer);
    held = null;
    bridge.hideHighlight();
    bridge.detach();
  };

  return {
    start() {
      if (on) return;
      on = true;
      front.load();
      void attach();
    },
    stop,
    pick,
    dispose() {
      stop();
      editor.off('component:selected', onSelect);
      editor.off('canvas:frame:load', onFrame);
      bridge.dispose();
      front.dispose();
    },
  };
}
