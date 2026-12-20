/**
 * Full-screen Settings page (`/settings` and `/settings/<section>`).
 *
 * Accessible from every page via the app menu (`Settings…`). Includes left
 * category navigation, instant cross-section search (`/`), live-wired controls,
 * and clean `createScope()` teardown.
 */
import type { Editor } from 'grapesjs';
import { cmdSettings, evSettings } from '../core/contracts';
import { createScope } from '../core/disposable';
import { el } from '../core/dom';
import { uiIcon } from '../icons';
import type { Session } from '../workspace/session';
import { brandBar } from '../workspace/ui/appMenu';
import { SETTINGS_SECTIONS, SettingsSectionId, isSettingsSection, sectionIcon } from './sections';
import { CLS, ensureSettingsCss } from './styles';

export { cmdSettings, evSettings };

export interface SettingsOptions {
  section?: SettingsSectionId;
}

export interface SettingsHandle {
  el: HTMLElement;
  select: (section: SettingsSectionId) => void;
  close: () => void;
}

export function openSettings(
  editor: Editor,
  opts: SettingsOptions = {},
  onClose: () => void = () => undefined,
  onSectionChange: (section: SettingsSectionId) => void = () => undefined,
): SettingsHandle {
  ensureSettingsCss();
  const scope = createScope();
  const session = (editor as any).workspace as Session | undefined;

  let activeSection: SettingsSectionId = opts.section && isSettingsSection(opts.section) ? opts.section : 'general';
  let searchQuery = '';

  const root = el('div', { class: CLS, role: 'region', 'aria-label': 'Settings' });

  const close = () => {
    if (scope.disposed) return;
    scope.dispose();
    root.remove();
    onClose();
  };

  // Top bar
  const searchIco = el('span', { class: `${CLS}-search-ico` });
  searchIco.innerHTML = uiIcon('search');
  const searchInput = el('input', {
    class: `${CLS}-search`,
    type: 'search',
    placeholder: 'Search settings…',
    'aria-label': 'Search settings',
  }) as HTMLInputElement;
  const closeBtn = el('button', {
    type: 'button',
    class: `${CLS}-close`,
    title: 'Close Settings (Esc)',
    'aria-label': 'Close Settings',
  }) as HTMLButtonElement;
  closeBtn.innerHTML = uiIcon('close');
  closeBtn.addEventListener('click', close);

  const top = el(
    'header',
    { class: `${CLS}-top` },
    brandBar(editor, close),
    el('span', { class: `${CLS}-crumb` }, el('span', { class: `${CLS}-crumb-sep` }, '/'), 'Settings'),
    el('div', { class: `${CLS}-search-wrap` }, searchIco, searchInput, el('span', { class: `${CLS}-kbd` }, '/')),
    closeBtn,
  );

  // Left nav
  const nav = el('nav', { class: `${CLS}-nav`, 'aria-label': 'Settings categories' });
  const navButtons = new Map<SettingsSectionId, HTMLButtonElement>();
  let lastGroup = '';
  for (const sec of SETTINGS_SECTIONS) {
    if (sec.group !== lastGroup) {
      lastGroup = sec.group;
      nav.append(el('div', { class: `${CLS}-nav-group` }, sec.group));
    }
    const btn = el(
      'button',
      { type: 'button', class: `${CLS}-nav-btn`, 'data-section': sec.id },
      sectionIcon(sec.icon),
      el('span', {}, sec.title),
    ) as HTMLButtonElement;
    btn.addEventListener('click', () => {
      searchQuery = '';
      searchInput.value = '';
      select(sec.id);
    });
    navButtons.set(sec.id, btn);
    nav.append(btn);
  }

  // Right content area
  const container = el('div', { class: `${CLS}-container` });
  const main = el('main', { class: `${CLS}-main` }, container);

  const body = el('div', { class: `${CLS}-body` }, nav, main);
  root.append(top, body);
  document.body.append(root);

  const paintNav = () => {
    navButtons.forEach((btn, id) => {
      if (!searchQuery && id === activeSection) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
  };

  const renderSection = (secId: SettingsSectionId) => {
    const spec = SETTINGS_SECTIONS.find((s) => s.id === secId) || SETTINGS_SECTIONS[0];
    container.innerHTML = '';
    container.append(
      el(
        'div',
        { class: `${CLS}-sec-head` },
        el('h1', { class: `${CLS}-sec-title` }, spec.title),
        el('p', { class: `${CLS}-sec-desc` }, spec.description),
      ),
      spec.render({ editor, session, scope, close }),
    );
    main.scrollTop = 0;
  };

  const renderSearch = (query: string) => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    container.innerHTML = '';
    let matchedCount = 0;

    for (const spec of SETTINGS_SECTIONS) {
      const rendered = spec.render({ editor, session, scope, close });
      const sectionMatches = terms.every((t) => `${spec.title} ${spec.description} ${spec.keywords}`.toLowerCase().includes(t));

      // Filter individual rows/cards when the section header itself doesn't match all terms
      let keptRows = 0;
      const cards = Array.from(rendered.querySelectorAll(`.${CLS}-card`));
      for (const c of cards) {
        const rows = Array.from(c.querySelectorAll<HTMLElement>('[data-search]'));
        if (sectionMatches) {
          keptRows += Math.max(1, rows.length);
          continue;
        }
        let cardHits = 0;
        for (const r of rows) {
          const hay = r.getAttribute('data-search') || '';
          const hit = terms.every((t) => hay.includes(t));
          r.hidden = !hit;
          if (hit) cardHits++;
        }
        if (cardHits === 0) (c as HTMLElement).hidden = true;
        else keptRows += cardHits;
      }

      if (keptRows > 0) {
        matchedCount += keptRows;
        container.append(
          el('div', { class: `${CLS}-sec-head` }, el('h2', { class: `${CLS}-sec-title` }, spec.title)),
          rendered,
        );
      }
    }

    if (matchedCount === 0) {
      container.append(
        el('div', { class: `${CLS}-empty` }, `No settings match “${query.trim()}”. Try searching for theme, font, outlook, resend, or reset.`),
      );
    }
    main.scrollTop = 0;
  };

  const select = (section: SettingsSectionId, notify = true) => {
    activeSection = isSettingsSection(section) ? section : 'general';
    paintNav();
    renderSection(activeSection);
    notify && onSectionChange(activeSection);
  };

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    paintNav();
    if (searchQuery) renderSearch(searchQuery);
    else renderSection(activeSection);
  });

  // Keyboard shortcuts: Esc closes (or clears search), `/` focuses search
  scope.on(
    document,
    'keydown',
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchInput.value) {
          e.stopPropagation();
          searchInput.value = '';
          searchQuery = '';
          paintNav();
          renderSection(activeSection);
          return;
        }
        // Let modal dialogs (confirm) close themselves first
        if (document.querySelector('.mjws-backdrop')) return;
        e.stopPropagation();
        close();
      } else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        searchInput.focus();
      }
    },
    true,
  );

  select(activeSection, false);
  return { el: root, select: (s) => select(s, true), close };
}

export default function registerSettingsCommand(editor: Editor) {
  let active: SettingsHandle | null = null;
  editor.Commands.add(cmdSettings, {
    run(ed, _sender, opts?: SettingsOptions) {
      if (active) {
        if (opts?.section) active.select(opts.section);
        return active;
      }
      const initialSection = opts?.section && isSettingsSection(opts.section) ? opts.section : 'general';
      active = openSettings(
        ed,
        { section: initialSection },
        () => {
          active = null;
          ed.stopCommand(cmdSettings);
          ed.trigger(evSettings, null);
        },
        (sec) => {
          ed.trigger(evSettings, sec);
        },
      );
      ed.trigger(evSettings, initialSection);
      return active;
    },
    stop() {
      const h = active;
      active = null;
      h?.close();
    },
  });
}
