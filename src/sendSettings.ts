/**
 * Sending settings: the Resend key, sender and allowed recipients, saved into
 * the server's .env through /api/send/settings. The portable package ships
 * without a key, so this is where it's pasted. A section of Settings (Projects
 * screen) and its own dialog from Send test ("Set up sending").
 *
 * The key is never shown again once saved, only its last four characters.
 * Only the computer running the server may change it; through the tunnel the
 * fields are read-only.
 */
import { SendSettings, saveSendSettings, sendSettings } from './sendTest';
import { W, dialog, el, toast } from './workspace/ui/kit';

/** The Sending section; `save()` resolves true when there was nothing to save or it saved. */
export async function sendingSettingsField() {
  const s = await sendSettings();
  if (!s) return null;
  const ro = !s.writable;
  const key = el('input', {
    class: `${W}-input`,
    type: 'password',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: s.keyFromEnv ? `${s.keyHint} (set on the server)` : s.key ? `${s.keyHint} saved · paste to replace` : 're_…',
    disabled: ro || s.keyFromEnv,
    'aria-label': 'Resend key',
  });
  const from = el('input', { class: `${W}-input`, value: s.from, placeholder: 'mahMail Test <test@your-domain.com>', disabled: ro, 'aria-label': 'Sender' });
  const allowed = el('input', { class: `${W}-input`, value: s.allowed, placeholder: '* (anyone)', disabled: ro, 'aria-label': 'Allowed recipients' });
  const label = (text: string, title: string) => el('label', { class: `${W}-label`, title }, text);
  const wrap = el(
    'div',
    { class: `${W}-form`, title: ro ? 'Change these on the computer running mahMail' : '' },
    label('Resend key', 'A Resend API key with Sending access. Saved in .env next to the server; never shown again.'),
    key,
    label('Sender', 'An address on a domain verified in Resend, e.g. mahMail Test <test@your-domain.com>.'),
    from,
    label('Allowed recipients', 'Who test emails may go to: addresses, @domains, or * for anyone (comma separated).'),
    allowed,
  );
  if (s.key && s.keyFromEnv) key.title = 'RESEND_API_KEY is set in the server’s environment';

  return {
    el: wrap,
    settings: s,
    /** Saves what changed; returns the new settings, or null when it failed (a toast says why). */
    async save(): Promise<SendSettings | null> {
      if (ro) return s;
      const values: { key?: string; from?: string; allowed?: string } = {};
      const k = key.value.trim();
      if (k) values.key = k;
      if (from.value.trim() !== s.from) values.from = from.value.trim();
      // Empty means anyone: sending needs at least one rule.
      const a = allowed.value.trim() || '*';
      if (a !== s.allowed) values.allowed = a;
      if (!Object.keys(values).length) return s;
      try {
        return await saveSendSettings(values);
      } catch (err: any) {
        toast(`Couldn’t save sending settings: ${err?.message || err}`, { kind: 'error' });
        return null;
      }
    },
  };
}

/** Its own dialog (Send test → Set up sending). Resolves with the saved settings, or null. */
export async function openSendingSettings(): Promise<SendSettings | null> {
  const field = await sendingSettingsField();
  if (!field) {
    toast('This server can’t save sending settings.', { kind: 'error' });
    return null;
  }
  const ro = !field.settings.writable;
  for (;;) {
    const choice = await dialog({
      title: 'Sending',
      body: field.el,
      buttons: ro ? [{ label: 'Close', value: '', primary: true }] : [{ label: 'Cancel', value: '' }, { label: 'Save', value: 'ok', primary: true }],
    });
    if (choice !== 'ok') return null;
    const saved = await field.save();
    if (saved) {
      toast(saved.enabled ? 'Sending is set up.' : 'Saved. Sending still needs a key, a sender and recipients.', { kind: 'done' });
      return saved;
    }
  }
}
