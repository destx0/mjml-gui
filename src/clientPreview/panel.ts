/**
 * Design panel, while a client is previewed on the canvas: what that client
 * removed or changed, what the render found, and its captured checks. It
 * updates itself after each redraw (no full panel render, so a field being
 * edited keeps its focus).
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS, h } from '../inspector/fields';
import { evClientFindings, getClientPreviewState } from '.';
import { realStatusLine } from './realOutlook';
import { findingsList, statusOf } from './ui';

export function clientPreviewSection(editor: Editor): HTMLElement | null {
  if (!getClientPreviewState(editor)) return null;
  const sec = h('section', { class: `${CLS}-sec mjcp-panel` });
  const head = h('div', { class: `${CLS}-sec-head` });
  const title = h('span', { class: `${CLS}-sec-title` });
  const body = h('div', { class: `${CLS}-sec-body` });
  sec.append(head, body);
  head.appendChild(title);

  const paint = () => {
    const state = getClientPreviewState(editor);
    if (!state) return;
    title.innerHTML = `${uiIcon('mail')}<span></span>`;
    (title.lastChild as HTMLElement).textContent = state.variant.name;
    title.title = 'The email as this client draws it (Hyper Elements client models). Pick another client in the viewport dock; Edit returns to the canvas.';
    const real = state.status === 'done' ? state.real : null;
    const st = real ? realStatusLine(real) : statusOf(state.status, state.findings, state.error);
    body.innerHTML = '';
    const line = h('div', { class: `mjcp-status is-${st.level}`, title: st.title.replace(/What the client.*?\(nothing selected\)\.\s*/, '') });
    line.innerHTML = '<i></i><span></span>';
    (line.lastChild as HTMLElement).textContent = st.text;
    line.style.marginBottom = '6px';
    body.appendChild(line);
    // A real render: only the captured checks (nothing was modeled).
    if (state.findings && (!real || state.checks.length)) body.appendChild(findingsList(state.findings, state.checks));
  };

  const onFindings = (): void => {
    if (!sec.isConnected) {
      editor.off(evClientFindings, onFindings);
      return;
    }
    paint();
  };
  editor.on(evClientFindings, onFindings);
  paint();
  return sec;
}
