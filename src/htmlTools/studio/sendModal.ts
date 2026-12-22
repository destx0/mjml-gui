/**
 * Studio's embedded Send Test modal controller.
 * Manages recipient filtering, selection, pasting lists, keyboard focus trap, and sending.
 */
import { esc } from '../../core/dom';
import { uiIcon } from '../../icons';
import { loadProduction } from '../../loadProduction';
import {
  SendPart,
  forgetRecipient,
  isEmail,
  lastRecipients,
  postSend,
  recentRecipients,
  recipientNames,
  rememberRecipients,
  saveRecentRecipients,
  sendStatus,
} from '../../sendTest';
import { pref } from '../../settings/preferences';
import { confirm } from '../../workspace/ui/kit';
import { titleOf } from '../toolsInfo';
import { StudioDom } from './domBuilder';
import { CLS, Doc, btn, h } from './types';

export interface SendModalDeps {
  dom: StudioDom;
  isClosed: () => boolean;
  getCurrent: () => Doc | null;
  hasRun: () => boolean;
  previewHtml: () => string;
  payloadOf: (html: string) => Promise<{ html: string; inline: SendPart[] }>;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createSendModal(deps: SendModalDeps) {
  const { dom, isClosed, getCurrent, hasRun, previewHtml, payloadOf, say } = deps;
  const {
    sendBg,
    sendDlg,
    sendBtn,
    sendGo,
    toInput,
    sendList,
    sendErr,
    sendAll,
    sendAllChk,
    sendCount,
    sendSubject,
    fromLine,
  } = dom;

  let sendEnabled = false;
  let fromAddr = '';
  let people: string[] = [];
  const ticked = new Set<string>();
  let sending = false;
  const key = (a: string) => a.trim().toLowerCase();

  const paintSend = () => {
    const q = toInput.value.trim().toLowerCase();
    const names = recipientNames();
    const shown = people.filter((a) => !q || a.toLowerCase().includes(q) || (names[key(a)] || '').toLowerCase().includes(q));
    sendList.innerHTML = '';
    shown.forEach((a) => {
      const on = ticked.has(key(a));
      const row = h('div', `${CLS}-send-person`);
      row.setAttribute('role', 'checkbox');
      row.setAttribute('aria-checked', String(on));
      row.tabIndex = 0;
      const chk = h('span', `${CLS}-chk`, uiIcon('check'));
      chk.setAttribute('aria-checked', String(on));
      const who = h('span', `${CLS}-send-who`);
      const name = names[key(a)];
      if (name) who.append(h('span', `${CLS}-send-name`, esc(name)));
      who.append(h('span', `${CLS}-send-addr`, esc(a)));
      const forget = btn(`${CLS}-send-forget`, uiIcon('close'), `Forget ${a}`, (ev) => {
        ev.stopPropagation();
        forgetRecipient(a);
        people = people.filter((x) => key(x) !== key(a));
        ticked.delete(key(a));
        paintSend();
      });
      row.append(chk, who, forget);
      const toggle = () => {
        on ? ticked.delete(key(a)) : ticked.add(key(a));
        sendErr.textContent = '';
        paintSend();
        (sendList.querySelector(`[data-addr="${CSS.escape(key(a))}"]`) as HTMLElement | null)?.focus();
      };
      row.dataset.addr = key(a);
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (ev) => (ev.key === ' ' || ev.key === 'Enter') && ev.target === row && (ev.preventDefault(), toggle()));
      sendList.append(row);
    });
    if (!shown.length) {
      const hint = !people.length
        ? 'No addresses yet. Type one above and press Enter.'
        : isEmail(q)
          ? `Press Enter to add ${q}`
          : 'No address matches.';
      sendList.append(h('div', `${CLS}-send-empty`, esc(hint)));
    }
    const shownOn = shown.filter((a) => ticked.has(key(a))).length;
    const state = shown.length && shownOn === shown.length ? 'true' : shownOn ? 'mixed' : 'false';
    sendAll.setAttribute('aria-checked', state);
    sendAllChk.setAttribute('aria-checked', state);
    sendAllChk.innerHTML = uiIcon(state === 'mixed' ? 'minus' : 'check');
    sendAll.hidden = !shown.length;
    sendAll.querySelector(`.${CLS}-send-all-l`)!.textContent = q ? 'Select all shown' : 'Select all';
    sendCount.textContent = ticked.size ? `${ticked.size} selected` : '';
    sendGo.innerHTML = `${uiIcon('send')}<span>${sending ? 'Sending…' : ticked.size ? `Send to ${ticked.size}` : 'Send'}</span>`;
    sendGo.disabled = sending || !ticked.size;
  };

  const toggleAllShown = () => {
    const q = toInput.value.trim().toLowerCase();
    const names = recipientNames();
    const shown = people.filter((a) => !q || a.toLowerCase().includes(q) || (names[key(a)] || '').toLowerCase().includes(q));
    const allOn = shown.every((a) => ticked.has(key(a)));
    shown.forEach((a) => (allOn ? ticked.delete(key(a)) : ticked.add(key(a))));
    paintSend();
  };
  sendAll.addEventListener('click', toggleAllShown);
  sendAll.addEventListener('keydown', (ev) => (ev.key === ' ' || ev.key === 'Enter') && (ev.preventDefault(), toggleAllShown()));

  const addTyped = (): boolean => {
    const parts = toInput.value
      .split(/[,;\s]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!parts.length) return false;
    const bad = parts.filter((a) => !isEmail(a));
    const good = parts.filter((a) => isEmail(a));
    if (bad.length) {
      sendErr.textContent = `Not an address: ${bad.join(', ')}`;
      return false;
    }
    good.forEach((a) => ticked.add(key(a)));
    people = [...good.filter((a) => !people.some((p) => key(p) === key(a))), ...people];
    saveRecentRecipients(good.map((address) => ({ address })));
    toInput.value = '';
    sendErr.textContent = '';
    paintSend();
    return true;
  };

  const setOpen = (open: boolean) => {
    if (!open) {
      if (sendBg.hidden) return;
      sendBg.hidden = true;
      sendBtn.setAttribute('aria-expanded', 'false');
      sendBtn.focus();
      return;
    }
    if (!sendEnabled) {
      say('Sending is not set up on this server', 'error');
      return;
    }
    people = recentRecipients();
    ticked.clear();
    lastRecipients().forEach((a) => ticked.add(key(a)));
    toInput.value = '';
    sendErr.textContent = '';
    const html = previewHtml();
    const cur = getCurrent();
    sendSubject.textContent = cur ? titleOf(html, cur.name) : '';
    sendSubject.title = sendSubject.textContent;
    fromLine.textContent = fromAddr ? `From ${fromAddr}` : '';
    paintSend();
    sendBg.hidden = false;
    sendBtn.setAttribute('aria-expanded', 'true');
    toInput.focus();
  };

  const send = async () => {
    const d = getCurrent();
    if (sending || !d || !hasRun()) return;
    if (toInput.value.trim() && !addTyped()) return;
    const to = people.filter((a) => ticked.has(key(a)));
    if (!to.length) {
      sendErr.textContent = 'Tick at least one address';
      return;
    }
    const over = pref('sendAskOver');
    if (over && to.length > over && !(await confirm('Send it to them all?', `This email to ${to.length} addresses.`, 'Send'))) return;
    sending = true;
    sendErr.textContent = '';
    paintSend();
    const shown = previewHtml();
    let msg: { html: string; inline: SendPart[] };
    try {
      msg = await payloadOf(shown);
    } catch {
      msg = { html: shown, inline: [] };
    }
    // Without it (the module didn't load) the email goes out as HTML only.
    const text = await loadProduction().then(({ plainText }) => plainText(shown), () => undefined);
    const res = await postSend({
      to,
      subject: titleOf(shown, d.name),
      html: msg.html,
      text,
      ...(msg.inline.length ? { inline: msg.inline } : {}),
    });
    sending = false;
    paintSend();
    if (res.ok) {
      rememberRecipients(to);
      setOpen(false);
      say(`Sent to ${res.to.join(', ')}`, 'ok');
    } else sendErr.textContent = res.error;
  };

  toInput.addEventListener('input', () => {
    sendErr.textContent = '';
    paintSend();
  });
  toInput.addEventListener('paste', () => setTimeout(() => /[,;\s]/.test(toInput.value.trim()) && addTyped()));
  toInput.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || ev.metaKey || ev.ctrlKey) return;
    ev.preventDefault();
    if (toInput.value.trim()) addTyped();
    else void send();
  });
  sendDlg.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(false);
    } else if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      ev.preventDefault();
      void send();
    } else if (ev.key === 'Tab') {
      const f = Array.from(sendDlg.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]')).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) (ev.preventDefault(), last.focus());
      else if (!ev.shiftKey && document.activeElement === last) (ev.preventDefault(), first.focus());
    }
  });
  sendBg.addEventListener('pointerdown', (ev) => ev.target === sendBg && setOpen(false));

  sendBtn.hidden = true;
  sendStatus().then((st) => {
    if (isClosed()) return;
    sendEnabled = !!st.enabled;
    fromAddr = st.from || '';
    sendBtn.hidden = !sendEnabled;
  });

  return {
    setOpen,
    send,
    addTyped,
    isOpen: () => !sendBg.hidden,
    fromAddr: () => fromAddr,
  };
}
