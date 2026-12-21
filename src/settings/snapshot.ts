/** Every mahMail preference in localStorage (for backup, import and reset). */
export const SETTINGS_KEY_PREFIXES = ['mahmail', 'mah-', 'mjml-'];

export function settingsSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !SETTINGS_KEY_PREFIXES.some((p) => k.startsWith(p))) continue;
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    }
  } catch {
    // storage unavailable
  }
  return out;
}
