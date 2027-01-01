/**
 * Email forensics (/forensics): a received email taken apart: its trackers,
 * who vouches for it, the way it came, what it was built with. A `.eml` or
 * `.msg` dropped anywhere in the app opens it. The page and the readers load
 * when it is first opened.
 */
import type { Editor } from 'grapesjs';
import { cmdForensics, cmdSendPanel, cmdStudio, evForensics } from '../core/contracts';
import { lazy } from '../core/lazy';
import type { Studio } from '../htmlTools/studio';
import { getLibraryActions } from '../library/context';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks, hasOpenProject } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';
import type { Report } from './analyze';

export { cmdForensics, evForensics };

const loadPage = lazy(async () => {
  const [page, clone] = await Promise.all([import('./view/ForensicsPage.svelte'), import('./clone')]);
  return { Page: page.default, ...clone };
});
canWarm('forensics', loadPage);
type Loaded = Awaited<ReturnType<typeof loadPage>>;

export interface Forensics {
  close: () => void;
  ready: Promise<void>;
  addFiles: (files: File[]) => Promise<void>;
}

/** As in analyze.ts, without loading it. */
const isMailFile = (f: File) => /\.(?:eml|msg)$/i.test(f.name) || f.type === 'message/rfc822' || f.type === 'application/vnd.ms-outlook';

function openForensics(editor: Editor, onClose: () => void): Forensics {
  let closed = false;
  let page: ReturnType<typeof mount> | null = null;
  const close = () => {
    if (closed) return;
    closed = true;
    blank.remove();
    page?.destroy();
    onClose();
  };
  const blank = coverPage('forensics', { onClose: close });

  const mount = ({ Page, cloneOf, cloneNote, mahOf }: Loaded) => {
    const links = appHeaderLinks(editor, close);
    const note = (what: string, c: ReturnType<typeof cloneOf>) => toast([what, cloneNote(c)].filter(Boolean).join(': '), { kind: 'done', ms: 6000 });
    return mountComponent(Page, {
      onClose: close,
      onMenu: links.onMenu,
      onHome: links.onHome,
      hasProject: () => hasOpenProject(editor),
      toStudio: async (r: Report) => {
        const c = cloneOf(r);
        const studio: Studio | null = await (editor.runCommand(cmdStudio, { force: true }) as { ready: Promise<Studio | null> }).ready;
        if (!studio) return;
        // The pictures first: the email finds them when it is drawn.
        if (c.images.length) await studio.addImages(c.images);
        await studio.addFiles([new File([c.html], `${c.stem}.html`, { type: 'text/html' })]);
        note('Cloned into Studio', c);
      },
      toMah: async (r: Report) => {
        const c = cloneOf(r);
        const actions = getLibraryActions(editor);
        if (!actions?.importEmail || !hasOpenProject(editor)) throw new Error('Open a project first: the .mah file goes there');
        let html = c.html;
        for (const image of c.images) {
          const path = await actions.addAsset?.(image);
          const was = image.name.replace(/\.[^.]+$/, '');
          const is = path?.replace(/^assets\//, '').replace(/\.[^.]+$/, '');
          // The project had one by that name already.
          if (is && is !== was) html = html.replace(new RegExp(`\\bcid:${was}(?=["'\\s)>])`, 'g'), `cid:${encodeURI(is)}`);
        }
        const name = await actions.importEmail(c.stem, mahOf(html));
        close();
        note(`Cloned as ${name}`, c);
      },
    });
  };
  const ready = loadPage().then(
    (mod) => {
      if (closed) return;
      page = mount(mod);
      blank.remove();
    },
    () => {
      if (closed) return;
      close();
      toast('Email forensics didn’t load. Reload the page and try again.', { kind: 'error' });
    },
  );
  return { close, ready, addFiles: async (files) => (await ready, page?.exports.addFiles(files)) };
}

/** The command, its event for the address bar, and emails dropped anywhere. */
export default function loadForensics(editor: Editor) {
  let page: Forensics | null = null;
  editor.Commands.add(cmdForensics, {
    run() {
      if (page) return page;
      page = openForensics(editor, () => {
        page = null;
        editor.stopCommand(cmdForensics);
        editor.trigger(evForensics, false);
      });
      editor.trigger(evForensics, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });

  // Before the page under the pointer: none of them reads an email, but Send test, which sends it.
  const onDrop = (ev: DragEvent) => {
    if (page || editor.Commands.isActive(cmdSendPanel) || document.querySelector('[role="dialog"][data-send]')) return;
    const files = Array.from(ev.dataTransfer?.files || []);
    if (!files.length || !files.every(isMailFile)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    void (editor.runCommand(cmdForensics) as Forensics).addFiles(files);
  };
  // A page that takes no files would leave the drop to the browser, which opens the file itself.
  const onOver = (ev: DragEvent) => {
    if (!page && Array.from(ev.dataTransfer?.items || []).some((i) => i.kind === 'file' && (i.type === 'message/rfc822' || i.type === 'application/vnd.ms-outlook' || !i.type))) ev.preventDefault();
  };
  window.addEventListener('drop', onDrop, true);
  window.addEventListener('dragover', onOver);
  editor.on('destroy', () => {
    window.removeEventListener('drop', onDrop, true);
    window.removeEventListener('dragover', onOver);
    page?.close();
  });
}
