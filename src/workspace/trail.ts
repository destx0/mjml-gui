/**
 * Breadcrumbs for components opened from an email (Edit component,
 * Ctrl/⌘-click in code, double-click): the session keeps the files you came
 * from, the top bar shows them, and going back re-selects the component use
 * you left from.
 */
import type { Component, Editor } from 'grapesjs';
import type { OpenFile, Session, TrailStep } from './session';

const same = (a: OpenFile, b: OpenFile) => a.kind === b.kind && a.name === b.name;

/** Index path of a component from the wrapper (stable when the same source reloads). */
export function indexPath(cmp: Component | null | undefined): number[] | undefined {
  const out: number[] = [];
  let c: Component | undefined | null = cmp;
  while (c && c.parent()) {
    out.unshift(c.parent()!.components().indexOf(c));
    c = c.parent();
  }
  return cmp && out.length ? out : undefined;
}

export function componentAtPath(editor: Editor, path: number[] | undefined): Component | undefined {
  let c: Component | undefined = editor.getWrapper() as Component | undefined;
  for (const i of path || []) c = c?.components().at(i) as Component | undefined;
  return path?.length ? c : undefined;
}

/**
 * The trail after opening `target` from the open file. Opening a file that's
 * already in the trail (a component that uses itself through others) goes
 * back to it instead of growing a loop.
 */
export function trailTo(target: OpenFile, current: OpenFile | null, trail: TrailStep[], select?: number[]): TrailStep[] {
  const at = trail.findIndex((t) => same(t, target));
  if (at >= 0) return trail.slice(0, at);
  return current ? [...trail, { ...current, ...(select ? { select } : {}) }] : [];
}

/** Open a component from the open file, remembering where you came from. */
export async function openFromHere(editor: Editor, session: Session, target: OpenFile): Promise<void> {
  const { file, trail } = session.state;
  if (file && same(file, target)) return;
  await session.openFile(target, { trail: trailTo(target, file, trail, indexPath(editor.getSelected())) });
}

/** Go back to step `i` of the trail and select the component use you left from. */
export async function backTo(editor: Editor, session: Session, i: number): Promise<void> {
  const trail = session.state.trail;
  const step = trail[i];
  if (!step) return;
  await session.openFile({ kind: step.kind, name: step.name }, { trail: trail.slice(0, i) });
  const cmp = componentAtPath(editor, step.select);
  if (!cmp) return;
  editor.select(cmp);
  try {
    (editor.Canvas as any).scrollTo?.(cmp, { behavior: 'smooth', block: 'center' });
  } catch {
    // not rendered yet
  }
}

/** Keep the trail's names right after a rename, and the code view's. */
export function renameInTrail(session: Session, kind: OpenFile['kind'], from: string, to: string): void {
  session.renamed({ kind, from, to });
  session.state.trail = session.state.trail.map((t) => (t.kind === kind && t.name === from ? { ...t, name: to } : t));
}
