/**
 * Images live in the project's `assets/` folder. The asset manager shows them
 * (as blob URLs) and uploads into the folder; picked images are stored in the
 * MJML as `assets/<name>` so the files stay portable.
 */
import type { Component, Editor } from 'grapesjs';
import { Session, evState } from '../session';
import { toast } from './kit';

const SRC_ATTRS = ['src', 'background-url', 'icon-src'];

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

  // Uploads go into the project folder.
  const config = am.getConfig?.() || am.config || {};
  const previousUpload = config.uploadFile;
  config.uploadFile = async (e: any) => {
    const project = session.state.project;
    if (!project) return previousUpload?.(e);
    const files: File[] = Array.from(e?.dataTransfer?.files || e?.target?.files || []);
    for (const file of files.filter((f) => f.type.startsWith('image/'))) {
      try {
        const path = await project.addAsset(file);
        const url = project.assetUrl(path)!;
        paths.set(url, path);
        am.add({ type: 'image', src: url, name: path.split('/').pop(), mjwsPath: path });
      } catch (err: any) {
        toast(`Couldn't add ${file.name}: ${err?.message || err}`, { kind: 'error' });
      }
    }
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
