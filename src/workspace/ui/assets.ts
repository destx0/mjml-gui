/**
 * Images live in the project's `assets/` folder. The asset manager shows them
 * (as blob URLs) and uploads into the folder; picked images are stored in the
 * source as `assets/<name>` so the files stay portable.
 */
import type { Component, Editor } from 'grapesjs';
import { Session, evState } from '../session';
import { toast } from './kit';
import { SVG_WARNING, isSvgSource, svgFileToPng } from '../../inspector/imageSource';

const SRC_ATTRS = ['src', 'background-url', 'icon-src'];

/**
 * Redraw the elements showing a `cid:` image: a new `assets/logo.png`
 * replaces the canvas placeholder of `cid:logo` right away.
 */
export function refreshCidImages(editor: Editor) {
  editor.getWrapper()?.onAll((cmp) => {
    const attrs = cmp.getAttributes();
    const refs = [attrs.src, attrs['background-url']].filter((v) => typeof v === 'string' && /^\s*cid:/i.test(v));
    refs.length && (cmp.view as any)?.rerender?.();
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
    const attrs = cmp.getAttributes() as Record<string, string>;
    let next: Record<string, string> | null = null;
    SRC_ATTRS.forEach((k) => {
      const path = attrs[k] && paths.get(attrs[k]);
      if (path) (next ||= { ...attrs })[k] = path;
    });
    const prop = cmp.get('src');
    if (typeof prop === 'string' && paths.has(prop)) cmp.set('src', paths.get(prop));
    next && cmp.setAttributes(next);
  };
  editor.on('component:update:attributes component:update:src', toPath);

  editor.on(evState, load);
  load();
}
