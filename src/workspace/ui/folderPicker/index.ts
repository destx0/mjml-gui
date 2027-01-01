/**
 * Choosing a folder on disk: the app's own picker where its server opens
 * folders (tools/daemon), else the browser's (Chrome, Edge).
 */
import { daemon, daemonJson } from '../../../core/daemon';
import { mountComponent } from '../../../ui/kit';
import { openDaemonFolder } from '../../daemonFs';
import { dialog, el } from '../kit';
import FolderPicker from './FolderPicker.svelte';

const browserPicker = () => (typeof window === 'undefined' ? undefined : (window as any).showDirectoryPicker);

/** A folder on disk can be opened here. */
export const canPickFolder = () => !!daemon() || typeof browserPicker() === 'function';

export interface PickOptions {
  /** What it is for: each remembers where it was last. */
  id: string;
  mode?: 'read' | 'readwrite';
  title?: string;
}

const KEY = 'mahmail.folderPicker';
function last(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
}

async function pickFromServer({ id, title = 'Open a folder' }: PickOptions): Promise<FileSystemDirectoryHandle | null> {
  const { workspaces } = await daemonJson<{ workspaces: { name: string; path: string }[] }>('/api/daemon/workspaces').catch(() => ({ workspaces: [] }));
  const body = el('div');
  let button: HTMLButtonElement | null = null;
  let name = '';
  const label = () => button && (button.textContent = name ? `Open “${name.length > 28 ? `${name.slice(0, 27)}…` : name}”` : 'Open');
  const picker = mountComponent<object, { chosen: () => Promise<string | null>; complain: (why: string) => void }>(FolderPicker, { start: last()[id] || workspaces[0]?.path || '', recent: workspaces.slice(0, 6), onshow: (n: string) => ((name = n), label()) }, body);
  let opened: FileSystemDirectoryHandle | null = null;
  const result = await dialog({
    title,
    body,
    wide: true,
    buttons: [
      { label: 'Cancel', value: '' },
      { label: 'Open', value: 'ok', primary: true },
    ],
    onOpen: (root) => {
      button = root.querySelector('.mjws-btn-primary');
      label();
    },
    canClose: async () => {
      const path = await picker.exports.chosen();
      if (!path) return false;
      try {
        opened = await openDaemonFolder(path);
      } catch (err: any) {
        picker.exports.complain(err?.message || String(err));
        return false;
      }
      try {
        localStorage.setItem(KEY, JSON.stringify({ ...last(), [id]: path }));
      } catch {
        // storage unavailable
      }
      return true;
    },
  });
  picker.destroy();
  return result === 'ok' ? opened : null;
}

/** Null: nothing chosen. */
export async function pickFolder(opts: PickOptions): Promise<FileSystemDirectoryHandle | null> {
  if (daemon()) return pickFromServer(opts);
  const picker = browserPicker();
  if (typeof picker !== 'function') return null;
  const ask = (mode: string) => picker.call(window, { id: opts.id, mode, ...(opts.id === 'mjml-workspace' ? { startIn: 'documents' } : {}) });
  try {
    return await ask(opts.mode ?? 'readwrite');
  } catch (err: any) {
    if (err?.name === 'AbortError') return null;
    throw err;
  }
}
