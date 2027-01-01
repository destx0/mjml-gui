/**
 * Studio image library & `cid:` mapping controller (browser-added images,
 * opened-folder `images/` directory, `images/cid-map.json`, and preview/send substitution).
 */
import type { Editor } from 'grapesjs';
import { packImages } from '../../clientPreview/packImages';
import { throughServer } from '../../clientPreview/realOutlook';
import { plural } from '../../core/dom';
import { resolveAssets } from '../../library/context';
import { onPref, pref } from '../../settings/preferences';
import { W as KIT_W, dialog, el as kitEl, prompt as promptDialog } from '../../workspace/ui/kit';
import { CodePaneHandle } from '../../codeEditor/codePane';
import { requestFolderPermission, scanFolderImages } from '../folderSync';
import {
  CID_MAP_NAME,
  CID_MAP_PATH,
  CidMap,
  IMAGES_FOLDER,
  ImageIndex,
  LibImage,
  imageStamp,
  addImages,
  clearAddedImages,
  indexImages,
  inlineParts,
  isImageFile,
  loadAddedImages,
  loadCidMap,
  markImages,
  mimeOf,
  missingCids,
  normalizeCidKey,
  parseCidMap,
  previewImages,
  removeImage,
  saveCidMap,
  serializeCidMap,
  unmarkImages,
} from '../imageLibrary';
import { readCidMapFromFolder, removeImageFromFolder, statDiskFile, writeCidMapToFolder, writeImageToFolder } from '../studioFolder';
import { Doc } from './types';

export interface ImageLibraryDeps {
  editor: Editor;
  code: CodePaneHandle;
  getFolder: () => FileSystemDirectoryHandle | null;
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  isClosed: () => boolean;
  trackWrite: <T>(p: Promise<T>) => Promise<T>;
  openCidMap: () => void;
  onLibraryChanged: () => void;
  onCidMapErrorChanged: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createImageLibraryController(deps: ImageLibraryDeps) {
  const {
    editor,
    code,
    getFolder,
    getCurrent,
    getPane,
    isClosed,
    trackWrite,
    openCidMap,
    onLibraryChanged,
    onCidMapErrorChanged,
    say,
  } = deps;

  let libAdded: LibImage[] = [];
  let libFolder: LibImage[] = [];
  let cidMap: CidMap = loadCidMap();
  let cidMapText = Object.keys(cidMap).length ? serializeCidMap(cidMap) : '{\n  \n}\n';
  let cidMapError = '';
  let cidMapMtime = 0;
  let cidMapOnDisk = false;
  let cidMapTimer = 0;
  let cidMapDirty = false;
  let lib: ImageIndex = indexImages([], [], cidMap);
  let libSig = '';
  let revealImages = false;

  const libUrls = new Map<Blob, string>();
  const libUrl = (img: LibImage) => {
    if (!img.blob) return img.onDisk?.url ?? '';
    let u = libUrls.get(img.blob);
    if (!u) {
      try {
        u = typeof URL.createObjectURL === 'function' && img.blob instanceof Blob ? URL.createObjectURL(img.blob) : '';
      } catch {
        u = '';
      }
      libUrls.set(img.blob, u);
    }
    return u;
  };

  const libChanged = () => {
    const activeAdded = getFolder() ? [] : libAdded;
    lib = indexImages(activeAdded, libFolder, cidMap);
    const live = new Set(lib.images.map((i) => i.blob));
    libUrls.forEach((u, b) => {
      if (live.has(b)) return;
      u && URL.revokeObjectURL(u);
      libUrls.delete(b);
    });
    const mapSig = Object.entries(cidMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    libSig = `${lib.images.map((i) => `${i.name}:${imageStamp(i)}:${i.source}`).join('|')}#${mapSig}#${pref('placeholderStyle')}`;
    onLibraryChanged();
  };

  const offStyle = onPref(['placeholderStyle'], () => isClosed() || libChanged());

  const previewAssets = (html: string) => resolveAssets(previewImages(html, lib, libUrl), editor);

  const pack = async (html: string, byPath: boolean) => {
    const marked = markImages(html, lib);
    return packImages(unmarkImages(resolveAssets(marked.html, editor)), await inlineParts(marked.used, byPath), { byPath });
  };
  /** The email with its images inside, to send or save. */
  const payloadOf = (html: string) => pack(html, false);
  /** For real renders only, never to send: the app's own server reads what is in an opened folder. */
  const renderPayloadOf = (html: string) => pack(html, throughServer());

  const writeCidMapNow = async () => {
    clearTimeout(cidMapTimer);
    cidMapTimer = 0;
    cidMapDirty = false;
    const folder = getFolder();
    if (folder) {
      const rootHandle = folder;
      const text = cidMapText;
      try {
        const r = await trackWrite(writeCidMapToFolder(rootHandle, text));
        if (getFolder() === rootHandle) {
          cidMapMtime = r.mtime;
          cidMapOnDisk = true;
        }
      } catch (err) {
        say(`Couldn’t save ${CID_MAP_PATH}: ${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    } else {
      saveCidMap(cidMap);
    }
  };

  const commitCidMapEdit = () => {
    clearTimeout(cidMapTimer);
    cidMapTimer = 0;
    if (isClosed() || !cidMapDirty) return;
    const parsed = parseCidMap(cidMapText);
    cidMapError = parsed.error;
    if (!parsed.error) cidMap = parsed.map;
    void writeCidMapNow();
    if (!parsed.error) libChanged();
    else onCidMapErrorChanged();
  };

  const onCidMapInput = (value: string) => {
    cidMapText = value;
    cidMapDirty = true;
    clearTimeout(cidMapTimer);
    cidMapTimer = window.setTimeout(commitCidMapEdit, 300);
  };

  const applyCidMapObject = async (next: CidMap) => {
    cidMap = { ...next };
    cidMapText = serializeCidMap(cidMap);
    cidMapError = '';
    if (getPane() === 'cidmap') code.setInputValue(cidMapText);
    libChanged();
    await writeCidMapNow();
  };

  const addMissingCidsToMap = () => {
    const current = getCurrent();
    const miss = current?.text ? missingCids(current.text, lib) : [];
    if (!miss.length) return false;
    const next: CidMap = { ...cidMap };
    let added = 0;
    for (const id of miss) {
      const exists = Object.keys(next).some((k) => normalizeCidKey(k).toLowerCase() === id.toLowerCase());
      if (!exists) {
        next[id] = '';
        added++;
      }
    }
    if (!added) return false;
    void applyCidMapObject(next);
    revealImages = true;
    openCidMap();
    say(`Added ${plural(added, 'image ID')} to ${CID_MAP_NAME}: set each filename`, 'ok');
    return true;
  };

  const promptMapCidToImage = async (img: LibImage) => {
    const current = getCurrent();
    const folder = getFolder();
    const miss = current?.text ? missingCids(current.text, lib) : [];
    const targetVal =
      img.path && img.path.toLowerCase().startsWith(`${IMAGES_FOLDER}/`) ? img.path.slice(IMAGES_FOLDER.length + 1) : img.path || img.name;
    let picked = '';
    if (miss.length) {
      const selectEl = kitEl('select', { class: `${KIT_W}-input` }) as HTMLSelectElement;
      miss.forEach((id) => selectEl.append(kitEl('option', { value: id }, `cid:${id}`)));
      selectEl.append(kitEl('option', { value: '__custom__' }, 'Other ID…'));
      const customInput = kitEl('input', {
        class: `${KIT_W}-input`,
        type: 'text',
        placeholder: 'e.g. headerLogo (without cid:)',
        hidden: true,
      }) as HTMLInputElement;
      selectEl.addEventListener('change', () => {
        customInput.hidden = selectEl.value !== '__custom__';
        if (!customInput.hidden) customInput.focus();
      });
      const body = kitEl(
        'div',
        { class: `${KIT_W}-field` },
        kitEl('label', { class: `${KIT_W}-label` }, `Image ID (cid:) to map to ${targetVal}`),
        selectEl,
        customInput,
        kitEl('p', { class: `${KIT_W}-hint` }, `Saved in ${folder ? CID_MAP_PATH : CID_MAP_NAME}.`),
      );
      const res = await dialog({
        title: `Map image ID → ${img.name}`,
        body,
        buttons: [
          { label: 'Cancel', value: '' },
          { label: 'Map', value: 'ok', primary: true },
        ],
      });
      if (res !== 'ok') return;
      picked = selectEl.value === '__custom__' ? customInput.value : selectEl.value;
    } else {
      const res = await promptDialog(`Map image ID → ${img.name}`, {
        label: 'Image ID (cid:)',
        placeholder: 'e.g. headerLogo (without cid:)',
        ok: 'Map',
        hint: `Maps cid:<id> in your templates to ${targetVal} (saved in ${folder ? CID_MAP_PATH : CID_MAP_NAME}).`,
      });
      if (!res) return;
      picked = res;
    }
    const key = normalizeCidKey(picked);
    if (!key) return;
    const next: CidMap = { ...cidMap };
    for (const k of Object.keys(next)) {
      if (normalizeCidKey(k).toLowerCase() === key.toLowerCase()) delete next[k];
    }
    next[key] = targetVal;
    await applyCidMapObject(next);
    say(`Mapped cid:${key} → ${targetVal}`, 'ok');
  };

  const unmapCidKey = async (cidKey: string) => {
    const next: CidMap = { ...cidMap };
    delete next[cidKey];
    await applyCidMapObject(next);
    say(`Unmapped cid:${cidKey}`);
  };

  const loadFolderImages = async (handle: FileSystemDirectoryHandle | null) => {
    let next: LibImage[] = [];
    if (handle) {
      try {
        next = (await scanFolderImages(handle)).map((f) => ({
          name: f.name,
          type: mimeOf(f.name, f.file?.type),
          ...(f.file ? { blob: f.file } : { onDisk: f.onDisk }),
          source: 'folder' as const,
          path: f.path,
        }));
      } catch {
        next = [];
      }
    }
    if (isClosed()) return;
    const sig = (list: LibImage[]) => list.map((i) => `${i.path}:${imageStamp(i)}`).join('|');
    if (sig(next) === sig(libFolder)) return;
    libFolder = next;
    libChanged();
  };

  const addToLibrary = async (files: File[]) => {
    const imgs = files.filter(isImageFile);
    if (!imgs.length) {
      say('No images there (.png, .jpg, .gif, .webp, .svg)', 'error');
      return;
    }
    const folder = getFolder();
    if (folder) {
      const rootHandle = folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      let written = 0;
      for (const f of imgs) {
        try {
          await trackWrite(writeImageToFolder(rootHandle, f));
          written++;
        } catch (err) {
          say(`Couldn’t save ${f.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
        }
      }
      if (isClosed() || getFolder() !== rootHandle) return;
      revealImages = true;
      await loadFolderImages(rootHandle);
      if (written) say(`${plural(written, 'image')} saved to ${IMAGES_FOLDER}/`, 'ok');
      return;
    }
    const n = await addImages(imgs);
    libAdded = await loadAddedImages();
    if (isClosed()) return;
    revealImages = true;
    libChanged();
    say(`${plural(n, 'image')} in the image library`, 'ok');
  };

  const dropImage = async (img: LibImage) => {
    const folder = getFolder();
    if (folder && img.source === 'folder' && img.path) {
      await trackWrite(removeImageFromFolder(folder, img.path));
      if (isClosed()) return;
      await loadFolderImages(folder);
      say(`${img.name} removed from ${IMAGES_FOLDER}/`);
      return;
    }
    await removeImage(img.name);
    libAdded = await loadAddedImages();
    if (isClosed()) return;
    libChanged();
    say(`${img.name} removed from the image library`);
  };

  const clearLibrary = async () => {
    const n = libAdded.length;
    await clearAddedImages();
    libAdded = [];
    if (isClosed()) return;
    libChanged();
    say(`${plural(n, 'added image')} removed${libFolder.length ? ' (the folder’s images stay)' : ''}`);
  };

  const applyDiskCidMap = (diskCid: { exists: boolean; mtime: number; map: CidMap; error: string; text: string }) => {
    cidMapOnDisk = diskCid.exists;
    cidMapMtime = diskCid.mtime;
    cidMap = diskCid.map;
    cidMapError = diskCid.error;
    cidMapText = diskCid.exists ? diskCid.text : '{\n  \n}\n';
    cidMapDirty = false;
  };

  const resetToBrowserCidMap = () => {
    cidMapOnDisk = false;
    cidMapMtime = 0;
    cidMap = loadCidMap();
    cidMapText = Object.keys(cidMap).length ? serializeCidMap(cidMap) : '{\n  \n}\n';
    cidMapError = '';
  };

  const syncCidMapFromDisk = async (handle: FileSystemDirectoryHandle): Promise<boolean> => {
    if (cidMapDirty) return false;
    const cidStat = await statDiskFile(handle, CID_MAP_PATH);
    if (cidStat.exists && cidStat.mtime !== cidMapMtime) {
      const diskCid = await readCidMapFromFolder(handle);
      applyDiskCidMap(diskCid);
      if (getPane() === 'cidmap') code.setInputValue(cidMapText);
      libChanged();
      return true;
    }
    if (!cidStat.exists && cidMapOnDisk) {
      cidMapOnDisk = false;
      cidMapMtime = 0;
      cidMap = {};
      cidMapError = '';
      cidMapText = '{\n  \n}\n';
      if (getPane() === 'cidmap') code.setInputValue(cidMapText);
      libChanged();
      return true;
    }
    return false;
  };

  const setLoadedAdded = (list: LibImage[]) => {
    libAdded = list;
  };

  return {
    get lib() {
      return lib;
    },
    get libSig() {
      return libSig;
    },
    get libAdded() {
      return libAdded;
    },
    get cidMap() {
      return cidMap;
    },
    get cidMapText() {
      return cidMapText;
    },
    get cidMapError() {
      return cidMapError;
    },
    get cidMapOnDisk() {
      return cidMapOnDisk;
    },
    get cidMapDirty() {
      return cidMapDirty;
    },
    get revealImages() {
      return revealImages;
    },
    set revealImages(v: boolean) {
      revealImages = v;
    },
    libChanged,
    previewAssets,
    payloadOf,
    renderPayloadOf,
    writeCidMapNow,
    commitCidMapEdit,
    onCidMapInput,
    applyCidMapObject,
    addMissingCidsToMap,
    promptMapCidToImage,
    unmapCidKey,
    addToLibrary,
    dropImage,
    clearLibrary,
    loadFolderImages,
    applyDiskCidMap,
    resetToBrowserCidMap,
    syncCidMapFromDisk,
    setLoadedAdded,
    dispose: () => {
      offStyle();
      clearTimeout(cidMapTimer);
      libUrls.forEach((u) => u && URL.revokeObjectURL(u));
      libUrls.clear();
    },
  };
}
