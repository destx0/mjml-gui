/**
 * Images live in the project's `assets/` folder. The canvas shows them from
 * there (the app's server), or as blob URLs; the source says `assets/<name>`, so the files stay portable.
 */
import type { Component, Editor } from 'grapesjs';
import { Session, evState } from '../session';
import { getAttrs } from '../../mah/editor/attrs';
import { T } from '../../mah/editor/convert';
import { changePictures, pictureRefs } from '../../mah/editor/pictures';

/**
 * Redraw the blocks showing a picture of the project: a new `assets/logo.png`
 * replaces the canvas placeholder of `cid:logo` right away. The source
 * doesn't change, so this is no undo step.
 */
export function refreshCidImages(editor: Editor) {
  const isCid = (src: string) => /^\s*(cid:|\.?\/?assets\/)/i.test(src);
  editor.getWrapper()?.onAll((cmp) => {
    // A text's own pictures are drawn from its source.
    const inText = cmp.get('type') === T.text && /<img\b[^>]*\ssrc=["']?\s*(cid:|\.?\/?assets\/)/i.test(String(cmp.get('content') || ''));
    if (inText) cmp.trigger('rerender');
    else if (pictureRefs(cmp).some(isCid)) (cmp.view as { renderAttributes?(): void } | undefined)?.renderAttributes?.();
  });
}

export function bindProjectAssets(editor: Editor, session: Session) {
  /** Addresses shown already. */
  const known = new Set<string>();
  let shownFor = '';

  async function load() {
    const project = session.state.project;
    const key = project?.id || '';
    if (key === shownFor) return;
    shownFor = key;
    known.clear();
    if (!project) return;
    const urls = await project.loadAssetUrls();
    urls.forEach((url) => known.add(url));
  }

  // Images added by the editor (dropped on the canvas, composited posters).
  editor.on('workspace:asset-added', (path: string) => {
    const url = session.state.project?.assetUrl(path);
    if (!url || known.has(url)) return;
    known.add(url);
    refreshCidImages(editor);
  });

  // Picked images: store the project path, not an address only this page knows.
  const toPath = (cmp: Component) => {
    if (getAttrs(cmp).some((a) => /blob:|\/api\/ws\//.test(a.value ?? ''))) changePictures(cmp, (src) => session.state.project?.assetPathOf(src));
  };
  editor.on('component:update:mahAttrs', toPath);

  editor.on(evState, load);
  load();
}
