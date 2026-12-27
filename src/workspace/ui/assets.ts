/**
 * Images live in the project's `assets/` folder. The asset manager shows them
 * (as blob URLs) and uploads into the folder; picked images are stored in the
 * source as `assets/<name>` so the files stay portable.
 */
import type { Component, Editor } from 'grapesjs';
import { Session, evState } from '../session';
import { toast } from './kit';
import { getAttrs } from '../../mah/editor/attrs';
import { T } from '../../mah/editor/convert';
import { changePictures, pictureRefs } from '../../mah/editor/pictures';
import { SVG_WARNING, isSvgSource, svgFileToPng } from '../../inspector/imageSource';

/**
 * Redraw the blocks showing a `cid:` picture: a new `assets/logo.png`
 * replaces the canvas placeholder of `cid:logo` right away. The source
 * doesn't change, so this is no undo step.
 */
export function refreshCidImages(editor: Editor) {
  const isCid = (src: string) => /^\s*cid:/i.test(src);
  editor.getWrapper()?.onAll((cmp) => {
    // A text's own pictures are drawn from its source.
    const inText = cmp.get('type') === T.text && /<img\b[^>]*\ssrc=["']?\s*cid:/i.test(String(cmp.get('content') || ''));
    if (inText) cmp.trigger('rerender');
    else if (pictureRefs(cmp).some(isCid)) (cmp.view as { renderAttributes?(): void } | undefined)?.renderAttributes?.();
  });
}

export function bindProjectAssets(editor: Editor, session: Session) {
  const am = editor.AssetManager as any;
  /** blob URL → project path */
  const paths = new Map<string, string>();
  let shownFor = '';

  async function load() {
    const project = session.state.project;
    const key = project?.id || '';
    if (key === shownFor) return;
    shownFor = key;
    // Drop the previous project's images.
    am.getAll()
      .filter((a: any) => a.get('mjwsPath'))
      .forEach((a: any) => am.remove(a));
    paths.clear();
    if (!project) return;
    const urls = await project.loadAssetUrls();
    urls.forEach((url, path) => {
      paths.set(url, path);
      am.add({ type: 'image', src: url, name: path.split('/').pop(), mjwsPath: path });
    });
  }

  // Images added by the editor (dropped on the canvas, composited posters).
  editor.on('workspace:asset-added', (path: string) => {
    const url = session.state.project?.assetUrl(path);
    if (!url || paths.has(url)) return;
    paths.set(url, path);
    am.add({ type: 'image', src: url, name: path.split('/').pop(), mjwsPath: path });
    refreshCidImages(editor);
  });

  // Uploads go into the project folder.
  const config = am.getConfig?.() || am.config || {};
  const previousUpload = config.uploadFile;
  config.uploadFile = async (e: any) => {
    const project = session.state.project;
    if (!project) return previousUpload?.(e);
    const files: File[] = Array.from(e?.dataTransfer?.files || e?.target?.files || []);
    const add = async (file: File) => {
      const path = await project.addAsset(file);
      const url = project.assetUrl(path)!;
      paths.set(url, path);
      am.add({ type: 'image', src: url, name: path.split('/').pop(), mjwsPath: path });
      return path;
    };
    for (const file of files.filter((f) => f.type.startsWith('image/'))) {
      try {
        await add(file);
        // Gmail and Outlook desktop don't show SVG: offer a PNG copy.
        if (isSvgSource(file.name) || file.type === 'image/svg+xml') {
          toast(`${file.name}: ${SVG_WARNING}`, {
            kind: 'error',
            ms: 12000,
            action: 'Add PNG copy',
            onAction: () =>
              svgFileToPng(file)
                .then(add)
                .then((path) => (toast(`Added ${path}`, { kind: 'done' }), refreshCidImages(editor), session.refreshStatus()))
                .catch((err) => toast(`Couldn't convert ${file.name}: ${err?.message || err}`, { kind: 'error' })),
          });
        }
      } catch (err: any) {
        toast(`Couldn't add ${file.name}: ${err?.message || err}`, { kind: 'error' });
      }
    }
    refreshCidImages(editor);
    session.refreshStatus();
  };

  // Picked images: store the project path, not the browser-only blob URL.
  const toPath = (cmp: Component) => {
    if (getAttrs(cmp).some((a) => a.value?.includes('blob:'))) changePictures(cmp, (src) => paths.get(src));
  };
  editor.on('component:update:mahAttrs', toPath);

  editor.on(evState, load);
  load();
}
