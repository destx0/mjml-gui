/** `cid:` references back to project images (imported emails, the canvas). */

/** `./assets/big%20hero.png` → `assets/big hero.png`: the project file an address in the email names. */
export function assetPath(ref: string): string {
  const path = ref.trim().replace(/^\.?\//, '');
  try {
    return decodeURI(path);
  } catch {
    // A lone `%` in the name: as written.
    return path;
  }
}

/** A project image's address (`assets/…`). */
export const isAssetRef = (ref: string): boolean => /^\s*\.?\/?assets\//.test(ref);

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];

/**
 * The project image a `cid:` reference names (imported emails, the
 * canvas): `cid:logo` → `assets/logo.png`, `cid:img=2Fa.png@mahmail` →
 * `assets/img/a.png`. `has` tells whether a project path exists.
 */
export function assetForCid(cid: string, has: (path: string) => boolean): string | undefined {
  const raw = assetPath(cid.trim().replace(/^cid:/i, ''));
  if (!raw) return undefined;
  const rfc = /^(.*)@mahmail$/i.exec(raw);
  if (rfc) {
    const path = `assets/${rfc[1].replace(/=([0-9A-F]{2})/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))}`;
    return has(path) ? path : undefined;
  }
  const local = raw.replace(/@.*$/, '');
  if (/\.[a-z0-9]+$/i.test(local) && has(`assets/${local}`)) return `assets/${local}`;
  for (const ext of IMAGE_EXTS) {
    for (const name of [local, local.toLowerCase()]) {
      if (has(`assets/${name}.${ext}`)) return `assets/${name}.${ext}`;
    }
  }
  return undefined;
}
