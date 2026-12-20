/**
 * Delivery settings sections: Compatibility, Sending & Recipients, and Export & EML.
 */
import { KEY_FAMILIES, familyName } from '../../compat/data';
import { CompatLevel, compatSettings, setCompatSettings, toggleCompatFamily } from '../../compat/settings';
import { cmdCompatGuide } from '../../core/contracts';
import { el } from '../../core/dom';
import { CidMode, cidMode, setCidMode } from '../../exportImages';
import { OutputMode, outputMode, setOutputMode } from '../../production';
import { sendingSettingsField } from '../../sendSettings';
import {
  forgetRecipient,
  isEmail,
  recentRecipients,
  recipientNames,
  rememberRecipients,
  saveRecentRecipients,
  sendStatus,
} from '../../sendTest';
import { FontMode, fontMode, setFontMode } from '../../webFonts';
import { toast } from '../../workspace/ui/kit';
import { appPreferences } from '../preferences';
import { CLS } from '../styles';
import { SectionContext, card, row, segmented, switchControl } from '../ui';

export function compatibilitySection({ editor, close }: SectionContext): HTMLElement {
  const wrap = el('div');
  const current = compatSettings();

  const openGuideBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Open Compatibility Guide');
  openGuideBtn.addEventListener('click', () => {
    close();
    editor.runCommand(cmdCompatGuide);
  });

  wrap.append(
    card(
      'Diagnostics & Reporting',
      'Control how email client compatibility issues appear in the code editor and export audit.',
      row(
        'Diagnostic level',
        'Choose whether to show all compatibility warnings, errors only, or silence markers.',
        segmented<CompatLevel>(
          [
            { value: 'all', label: 'All issues' },
            { value: 'errors', label: 'Errors only' },
            { value: 'off', label: 'Off' },
          ],
          current.level,
          (level) => setCompatSettings({ level }),
        ),
        { keywords: 'compatibility diagnostics warnings errors caniemail' },
      ),
      row('Feature reference', 'Browse Can I Email support tables and check your open email.', openGuideBtn, {
        keywords: 'compatibility guide caniemail reference',
      }),
    ),
  );

  const familyGrid = el('div', { class: `${CLS}-checks`, 'data-search': 'clients families apple mail gmail outlook yahoo samsung' });
  const paintFamilies = () => {
    familyGrid.innerHTML = '';
    const active = new Set(compatSettings().families);
    for (const fam of KEY_FAMILIES) {
      const cb = el('input', { type: 'checkbox' }) as HTMLInputElement;
      cb.checked = active.has(fam);
      cb.disabled = active.has(fam) && active.size === 1;
      cb.addEventListener('change', () => {
        toggleCompatFamily(fam);
        paintFamilies();
      });
      familyGrid.append(el('label', { class: `${CLS}-check-tile` }, cb, el('span', {}, familyName(fam))));
    }
  };
  paintFamilies();

  const famCard = card('Target Email Client Families', 'At least one inbox family stays checked.');
  famCard.append(familyGrid);
  wrap.append(famCard);

  return wrap;
}

export function sendingSection(): HTMLElement {
  const wrap = el('div');

  const serverSlot = el('div');
  const statusPill = el('span', { class: `${CLS}-pill` }, 'Checking server…');
  wrap.append(serverSlot);

  void (async () => {
    const [status, field] = await Promise.all([sendStatus().catch(() => null), sendingSettingsField().catch(() => null)]);
    if (status) {
      statusPill.textContent = status.enabled ? `Ready (${status.from || 'configured'})` : 'Not configured';
      statusPill.className = `${CLS}-pill ${status.enabled ? `${CLS}-pill-ok` : `${CLS}-pill-warn`}`;
    } else {
      statusPill.textContent = 'Unavailable on this host';
      statusPill.className = `${CLS}-pill ${CLS}-pill-warn`;
    }

    if (field) {
      const saveBtn = el('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-primary` }, 'Save sending config') as HTMLButtonElement;
      saveBtn.disabled = !field.settings.writable;
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          const saved = await field.save();
          if (saved) {
            toast(saved.enabled ? 'Sending is configured and ready.' : 'Saved. Add a Resend key, sender, and allowed recipients to enable sending.');
            statusPill.textContent = saved.enabled ? `Ready (${saved.from || 'configured'})` : 'Not configured';
            statusPill.className = `${CLS}-pill ${saved.enabled ? `${CLS}-pill-ok` : `${CLS}-pill-warn`}`;
          }
        } finally {
          saveBtn.disabled = !field.settings.writable;
        }
      });

      serverSlot.append(
        card(
          'Resend API & Server Config',
          'Saved to `.env` on the machine running mahMail. Never committed or bundled into exports.',
          row('Server status', 'Live check against `/api/send`.', statusPill, { keywords: 'resend api status server' }),
          row(
            'Credentials & rules',
            field.settings.writable
              ? 'Update your Resend API key, verified From address, and allowed recipients.'
              : 'Read-only over remote access. Edit on the local PC running mahMail.',
            el('div', { style: 'display:flex;flex-direction:column;gap:10px;width:100%' }, field.el, el('div', {}, saveBtn)),
            { stack: true, keywords: 'resend api key sender from allowed recipients env' },
          ),
        ),
      );
    } else {
      serverSlot.append(
        card(
          'Resend API & Server Config',
          'Test sending requires the local mahMail Node server (`node serve.js`).',
          row('Server status', 'This host does not expose `/api/send/settings`.', statusPill, { keywords: 'resend server send' }),
        ),
      );
    }
  })();

  const chipsWrap = el('div', { class: `${CLS}-chips` });
  const addInput = el('input', {
    class: `${CLS}-input`,
    type: 'email',
    placeholder: 'qa@your-domain.com',
    'aria-label': 'Add test recipient',
  }) as HTMLInputElement;
  const addBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Add');
  const clearRecBtn = el('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-danger` }, 'Clear all') as HTMLButtonElement;

  const paintRecipients = () => {
    chipsWrap.innerHTML = '';
    const list = recentRecipients();
    const names = recipientNames();
    clearRecBtn.disabled = list.length === 0;
    if (!list.length) {
      chipsWrap.append(el('span', { class: `${CLS}-row-hint` }, 'No remembered test recipients yet.'));
      return;
    }
    for (const addr of list) {
      const label = names[addr.toLowerCase()] ? `${names[addr.toLowerCase()]} <${addr}>` : addr;
      const del = el('button', { type: 'button', title: `Remove ${addr}`, 'aria-label': `Remove ${addr}` }, '×');
      del.addEventListener('click', () => {
        forgetRecipient(addr);
        paintRecipients();
      });
      chipsWrap.append(el('span', { class: `${CLS}-chip` }, label, del));
    }
  };
  paintRecipients();

  const addRecipient = () => {
    const v = addInput.value.trim();
    if (!isEmail(v)) return toast('Enter a valid email address.', { kind: 'error' });
    rememberRecipients([v]);
    addInput.value = '';
    paintRecipients();
  };
  addBtn.addEventListener('click', addRecipient);
  addInput.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), addRecipient()));
  clearRecBtn.addEventListener('click', () => {
    saveRecentRecipients([]);
    paintRecipients();
    toast('Cleared remembered test recipients.');
  });

  wrap.append(
    card(
      'Remembered Test Recipients',
      'Addresses offered as one-click recipients in Studio and Send Test.',
      row('Add recipient', 'Pre-seed QA addresses or team inboxes.', el('div', { class: `${CLS}-row-ctrl` }, addInput, addBtn, clearRecBtn), {
        keywords: 'recipients email test address list qa',
      }),
      row('Saved addresses', 'Click × to remove any remembered address.', chipsWrap, {
        stack: true,
        keywords: 'saved recipients chips forget',
      }),
    ),
  );

  return wrap;
}

export function exportSection(): HTMLElement {
  const wrap = el('div');
  const prefs = appPreferences.get();

  const fromInput = el('input', {
    class: `${CLS}-input`,
    value: prefs.exportDefaultFrom,
    placeholder: 'sender@example.com',
    'aria-label': 'Default EML From address',
  }) as HTMLInputElement;
  fromInput.addEventListener('change', () => appPreferences.set({ exportDefaultFrom: fromInput.value.trim() }));

  const subjInput = el('input', {
    class: `${CLS}-input`,
    value: prefs.exportDefaultSubject,
    placeholder: 'Email subject fallback',
    'aria-label': 'Default EML subject',
  }) as HTMLInputElement;
  subjInput.addEventListener('change', () => appPreferences.set({ exportDefaultSubject: subjInput.value.trim() }));

  wrap.append(
    card(
      'Compiled HTML & Asset Modes',
      'Shared defaults used by Export, Copy HTML, .eml downloads, and test sends.',
      row(
        'HTML output format',
        'Minified runs email-comb + html-crush; Readable keeps indentation.',
        segmented<OutputMode>(
          [
            { value: 'minified', label: 'Minified' },
            { value: 'readable', label: 'Readable' },
          ],
          outputMode(),
          (m) => setOutputMode(m),
        ),
        { keywords: 'html export minify readable production output' },
      ),
      row(
        'Project image CID naming',
        'How local `assets/…` images are referenced in exported HTML and .eml parts.',
        segmented<CidMode>(
          [
            { value: 'clean', label: 'cid:name' },
            { value: 'rfc', label: 'cid:file@mahmail' },
            { value: 'keep', label: 'Keep paths' },
          ],
          cidMode(),
          (m) => setCidMode(m),
        ),
        { keywords: 'cid images inline mime attachments export' },
      ),
      row(
        'Web font embedding',
        'Link self-hosted fonts by URL, inline them as base64, or omit font faces.',
        segmented<FontMode>(
          [
            { value: 'link', label: 'Link URL' },
            { value: 'inline', label: 'Inline base64' },
            { value: 'off', label: 'Off' },
          ],
          fontMode(),
          (m) => setFontMode(m),
        ),
        { keywords: 'web fonts woff2 inline embed link' },
      ),
    ),
  );

  wrap.append(
    card(
      'EML & Batch Export Defaults',
      'Fallback headers and batch ZIP behavior.',
      row('Default EML From', 'Used when an exported email has no explicit sender.', fromInput, { keywords: 'eml from sender header' }),
      row('Default EML Subject', 'Fallback subject when `<title>` is empty.', subjInput, { keywords: 'eml subject title header' }),
      row(
        'Minify batch ZIP exports',
        'Default to minified HTML when exporting a folder batch ZIP from Studio.',
        switchControl(prefs.exportBatchMinify, 'Minify batch ZIP exports', (on) => appPreferences.set({ exportBatchMinify: on })),
        { keywords: 'batch zip minify export studio' },
      ),
    ),
  );

  return wrap;
}
