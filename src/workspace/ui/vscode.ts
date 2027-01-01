/**
 * "Open in VS Code" via `vscode://file/<absolute path>` links.
 *
 * The app's own server knows where a folder it opened is. Browsers never
 * reveal a picked folder's real path, so for those we ask for it once per
 * workspace (e.g. `/home/me/emails`) and remember it in this browser.
 */
import { daemonDir } from '../daemonFs';
import { kvGet, kvSet } from '../idb';
import { Session } from '../session';
import { el, prompt, toast, W } from './kit';

const key = (session: Session) => `vscode-path:${session.state.workspace?.name || ''}`;

/** Browser storage (OPFS) has no folder on disk; the home screen records which kind is open. */
const isBrowserStorage = async (session: Session) => {
  if (!session.state.workspace) return true;
  if (daemonDir(session.state.workspace.root)) return false;
  const root = await kvGet<{ kind?: string; handle?: FileSystemDirectoryHandle }>('root');
  if (root?.handle && (await (root.handle as any).isSameEntry?.(session.state.workspace.root).catch(() => false))) return root.kind === 'opfs';
  return !session.state.workspace.name;
};

/** `#`, `?` and `%` in names are escaped per path segment (encodeURI leaves them). */
export const vscodeUrl = (absPath: string, line?: number) =>
  `vscode://file${absPath.startsWith('/') ? '' : '/'}${absPath.replace(/\\/g, '/').split('/').map((seg) => encodeURIComponent(seg).replace(/%3A/gi, ':')).join('/')}${line ? `:${line}` : ''}`;

const clean = (path: string) => path.trim().replace(/[\\/]+$/, '');

/** Ask for the folder's full path and remember it. `setup` words it for first-time folder setup. */
async function askFolderPath(session: Session, setup = false) {
  const name = session.state.workspace?.name || 'your workspace folder';
  const path = await prompt(setup ? 'Folder path' : 'Where is this folder?', {
    label: `Full path of “${name}” on this computer`,
    placeholder: `/home/you/${name}`,
    ok: setup ? 'Save' : 'Open',
    cancel: setup ? 'Skip' : 'Cancel',
    hint: 'Browsers can’t see folder paths; used for Open in VS Code. Change it in Settings.',
  });
  if (!path) return undefined;
  await kvSet(key(session), clean(path));
  return clean(path);
}

/** During setup: ask for the picked folder's path once, unless it's already known. */
export async function rememberFolderPath(session: Session) {
  if (!session.state.workspace || knownPath(session) || (await kvGet<string>(key(session)))) return;
  await askFolderPath(session, true).catch(() => undefined);
}

const knownPath = (session: Session) => daemonDir(session.state.workspace?.root)?.absPath;

async function folderPath(session: Session, ask: boolean) {
  const known = knownPath(session);
  if (known) return known;
  const path = await kvGet<string>(key(session));
  if (path) return clean(path);
  return ask ? askFolderPath(session) : undefined;
}

export async function openInVsCode(session: Session, opts: { scope: 'file' | 'project' | 'workspace'; projectId?: string } = { scope: 'file' }) {
  if (await isBrowserStorage(session)) {
    toast('Browser-storage projects have no folder to open in VS Code.', { kind: 'error' });
    return;
  }
  const base = await folderPath(session, true);
  if (!base) return;
  const projectId = opts.projectId || session.state.project?.id;
  let target = base;
  if (opts.scope !== 'workspace' && projectId) target += `/${projectId}`;
  if (opts.scope === 'file' && session.state.file && session.state.project) {
    await session.flush();
    target += `/${session.pathOf(session.diskFile(session.state.file))}`;
  }
  window.location.href = vscodeUrl(target);
}

/** The folder path for Settings (null for browser storage): its saved value and how to save a new one. */
export async function vscodeFolderSetting(session: Session): Promise<{ value: string; save: (path: string) => Promise<void> } | null> {
  if (!session.state.workspace || knownPath(session) || (await isBrowserStorage(session))) return null;
  return { value: (await kvGet<string>(key(session))) || '', save: (path: string) => kvSet(key(session), clean(path)) };
}

/** Settings row: the folder path (for the Settings dialog). */
export async function vscodeSettingsField(session: Session) {
  if (!session.state.workspace || knownPath(session) || (await isBrowserStorage(session))) return null;
  const input = el('input', { class: `${W}-input`, value: (await kvGet<string>(key(session))) || '', placeholder: `/home/you/${session.state.workspace.name}` });
  const wrap = el('div', { class: `${W}-form` }, el('label', { class: `${W}-label` }, 'Folder path (for Open in VS Code)'), input);
  return {
    el: wrap,
    save: () => kvSet(key(session), clean(input.value)),
  };
}
