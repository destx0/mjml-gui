/**
 * Design panel: what the selected element (or, with nothing selected, the
 * whole email) uses that may break in the chosen inboxes.
 */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS } from '../inspector/fields';
import { getWebFonts } from '../webFonts';
import { compatData, loadCompat } from './data';
import { diagnose, groupIssues } from './diagnose';
import { emailIssues } from './guide';
import { cmdCompatGuide } from './monaco';
import { compatSettings } from './settings';
import { ensureCompatStyles, h, issueList } from './ui';

const CSS = `
.mjc-panel .mjc-pop-list { margin: 0 8px 4px 12px; }
.mjc-panel-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 12px 0 16px; color: var(--mj-fg-3); font-size: 11px; }
`;

function ensurePanelStyles() {
  ensureCompatStyles();
  if (document.head.querySelector('style[data-mjml-compat-panel]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-compat-panel', '');
  style.textContent = CSS;
  document.head.appendChild(style);
}

/**
 * Section listing the features that may break (errors and warnings), or
 * `null` when there are none, the data isn't loaded or checks are off.
 * `onLoaded` is called once if the data was still loading.
 */
export function compatSection(editor: Editor, cmp: Component | undefined, onLoaded?: () => void): HTMLElement | null {
  if (compatSettings().level === 'off') return null;
  if (!compatData()) {
    onLoaded && loadCompat().then(onLoaded, () => undefined);
    return null;
  }
  let issues;
  try {
    issues = cmp
      ? diagnose(String(cmp.toHTML?.() || ''), { families: compatSettings().families, webFonts: getWebFonts(editor).map((f) => f.family) })
      : emailIssues(editor);
  } catch {
    return null;
  }
  const level = compatSettings().level;
  const groups = groupIssues(issues.filter((i) => i.severity === 'error' || (level === 'all' && i.severity === 'warning')));
  if (!groups.length) return null;
  ensurePanelStyles();
  const sec = h('section', `${CLS}-sec mjc-panel`);
  const head = h('div', `${CLS}-sec-head`);
  const title = h('span', `${CLS}-sec-title`);
  title.innerHTML = uiIcon('alert');
  title.appendChild(document.createTextNode('Email support'));
  title.title = 'Features here that fail in some of your inboxes. Click one for details and what to use instead.';
  head.appendChild(title);
  sec.append(
    head,
    issueList(groups, { onPick: (g) => editor.runCommand(cmdCompatGuide, { slug: g.feature.slug, tab: 'email' }), limit: 6 }),
  );
  const foot = h('div', 'mjc-panel-foot');
  const all = h('button', 'mjc-link', 'Open guide');
  all.type = 'button';
  all.addEventListener('click', () => editor.runCommand(cmdCompatGuide, { tab: 'email' }));
  foot.append(h('span', '', `For ${compatSettings().families.length === 5 ? 'the main inboxes' : 'your chosen inboxes'}`), all);
  sec.appendChild(foot);
  return sec;
}
