/**
 * Workspace settings sections: General & Appearance.
 */
import { el } from '../../core/dom';
import {
  DESKS,
  DESK_COLORS,
  DeskColorId,
  DeskId,
  applyDesk,
  applyDeskColor,
  currentDesk,
  currentDeskColor,
} from '../../ui/canvasDesk';
import { isSpacingGuidesOn, setSpacingGuides } from '../../ui/canvasInspector';
import { applyTheme, currentThemeId, listThemes } from '../../ui/theme';
import { canUpdateApp, checkForAppUpdate } from '../../workspace/appUpdate';
import { toast } from '../../workspace/ui/kit';
import { vscodeSettingsField } from '../../workspace/ui/vscode';
import { StartupPage, appPreferences } from '../preferences';
import { CLS } from '../styles';
import { SectionContext, card, row, segmented, switchControl } from '../ui';

export function generalSection({ session }: SectionContext): HTMLElement {
  const wrap = el('div');
  const prefs = appPreferences.get();

  wrap.append(
    card(
      'Startup & Navigation',
      'Choose where mahMail opens when visiting the root address (/).',
      row(
        'Default landing page',
        'Opening `/` lands directly on Studio by default, or switch to Projects.',
        segmented<StartupPage>(
          [
            { value: 'studio', label: 'Studio' },
            { value: 'projects', label: 'Projects' },
          ],
          prefs.startupPage,
          (v) => {
            appPreferences.set({ startupPage: v });
            toast(`Landing page set to ${v === 'studio' ? 'Studio' : 'Projects'}.`);
          },
        ),
        { keywords: 'home startup landing default route root' },
      ),
    ),
  );

  if (session) {
    const author = session.getAuthor();
    const nameInput = el('input', {
      class: `${CLS}-input`,
      value: author.name,
      placeholder: 'Your name',
      'aria-label': 'Name on versions',
    }) as HTMLInputElement;
    const emailInput = el('input', {
      class: `${CLS}-input`,
      type: 'email',
      value: author.email,
      placeholder: 'you@example.com',
      'aria-label': 'Email on versions',
    }) as HTMLInputElement;

    const saveAuthor = () => {
      void session.setAuthor({ name: nameInput.value.trim(), email: emailInput.value.trim() });
    };
    nameInput.addEventListener('change', saveAuthor);
    emailInput.addEventListener('change', saveAuthor);

    wrap.append(
      card(
        'Version History Author',
        'Stored in this browser only and written into the local git commits you save.',
        row('Author name', 'Displayed in project history and commit graphs.', nameInput, { keywords: 'git author name commits' }),
        row('Author email', 'Email address attached to saved versions.', emailInput, { keywords: 'git author email commits' }),
      ),
    );

    const vscodeSlot = el('div');
    wrap.append(vscodeSlot);
    void vscodeSettingsField(session).then((field) => {
      if (!field) return;
      const saveBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Save path');
      saveBtn.addEventListener('click', async () => {
        await field.save();
        toast('VS Code folder path saved.');
      });
      vscodeSlot.append(
        card(
          'External Editor (VS Code)',
          'Used for "Open in VS Code" (`vscode://file/…`) links from your local workspace folder.',
          row(
            'Workspace absolute path',
            'Browsers do not expose full folder paths automatically.',
            el('div', { class: `${CLS}-row-ctrl` }, field.el, saveBtn),
            { stack: true, keywords: 'vscode folder path editor external' },
          ),
        ),
      );
    });
  }

  const updateControls = el('div', { class: `${CLS}-row-ctrl` });
  if (canUpdateApp()) {
    const checkBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Check for updates');
    checkBtn.addEventListener('click', () => void checkForAppUpdate());
    updateControls.append(checkBtn);
  } else {
    updateControls.append(el('span', { class: `${CLS}-pill` }, 'Hosted / Dev build'));
  }
  const installBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Windows install guide');
  installBtn.addEventListener('click', () => void window.open('/install', '_blank', 'noopener'));
  updateControls.append(installBtn);

  wrap.append(
    card(
      'Application & Updates',
      'Portable copy updates and offline desktop installation.',
      row('Desktop updates', 'Check for a newer portable build or open the one-line Windows installer.', updateControls, {
        keywords: 'update version install windows portable',
      }),
    ),
  );

  return wrap;
}

export function appearanceSection({ editor }: SectionContext): HTMLElement {
  const wrap = el('div');
  let polarityFilter: 'all' | 'dark' | 'light' = 'all';
  let activeId = currentThemeId();
  const themes = listThemes();

  const themeCard = el('section', { class: `${CLS}-card` });
  const filterSeg = segmented<'all' | 'dark' | 'light'>(
    [
      { value: 'all', label: `All (${themes.length})` },
      { value: 'dark', label: 'Dark' },
      { value: 'light', label: 'Light' },
    ],
    'all',
    (next) => {
      polarityFilter = next;
      paintThemes();
    },
  );
  const head = el(
    'div',
    { class: `${CLS}-card-head` },
    el(
      'div',
      {},
      el('h3', { class: `${CLS}-card-title` }, 'Color Theme'),
      el('p', { class: `${CLS}-card-sub` }, 'Omarchy palette applied across Studio, Monaco, DevTools, and the .mah editor.'),
    ),
    filterSeg,
  );
  const grid = el('div', { class: `${CLS}-themes-grid`, 'data-search': 'theme dark light palette omarchy color appearance' });
  themeCard.append(head, grid);

  const paintThemes = () => {
    grid.innerHTML = '';
    const visible = polarityFilter === 'all' ? themes : themes.filter((t) => t.mode === polarityFilter);
    for (const t of visible) {
      const [, bg, surface, fg, accent] = t.swatches;
      const btn = el(
        'button',
        { type: 'button', class: `${CLS}-theme-card`, 'aria-pressed': String(t.id === activeId) },
        el(
          'div',
          { class: `${CLS}-theme-swatches` },
          el('span', { class: `${CLS}-theme-dot`, style: `background:${bg}` }),
          el('span', { class: `${CLS}-theme-dot`, style: `background:${surface}` }),
          el('span', { class: `${CLS}-theme-dot`, style: `background:${accent}` }),
          el('span', { class: `${CLS}-theme-dot`, style: `background:${fg}` }),
        ),
        el('div', { class: `${CLS}-theme-name` }, t.name),
        el('div', { class: `${CLS}-theme-meta` }, t.mode === 'dark' ? 'Dark' : 'Light'),
      ) as HTMLButtonElement;
      btn.addEventListener('click', () => {
        activeId = t.id;
        applyTheme(t.id, true);
        paintThemes();
      });
      grid.append(btn);
    }
  };
  paintThemes();
  wrap.append(themeCard);

  const deskPattern = segmented<DeskId>(
    DESKS.map((d) => ({ value: d.id, label: d.label })),
    currentDesk(),
    (id) => applyDesk(id, true),
  );

  const deskColorWrap = el('div', { class: `${CLS}-swatches` });
  let curColor = currentDeskColor();
  const paintDeskColors = () => {
    deskColorWrap.innerHTML = '';
    for (const c of DESK_COLORS) {
      const b = el(
        'button',
        { type: 'button', class: `${CLS}-swatch-btn`, 'aria-pressed': String(c.id === curColor) },
        el('span', { class: `${CLS}-swatch-circle`, style: `background:${c.dark}` }),
        c.label,
      );
      b.addEventListener('click', () => {
        curColor = c.id as DeskColorId;
        applyDeskColor(curColor, true);
        paintDeskColors();
      });
      deskColorWrap.append(b);
    }
  };
  paintDeskColors();

  wrap.append(
    card(
      'Canvas Desk & Guides',
      'Backdrop and alignment aids behind the email canvas.',
      row('Desk pattern', 'Subtle background texture behind the email.', deskPattern, { stack: true, keywords: 'desk pattern dots graph canvas background' }),
      row('Desk tint', 'Neutral surface tone around the email artboard.', deskColorWrap, { stack: true, keywords: 'desk color grey charcoal sage canvas' }),
      row(
        'Spacing guides',
        'Show margin/padding overlays on hovered elements in the visual editor.',
        switchControl(isSpacingGuidesOn(), 'Spacing guides', (on) => setSpacingGuides(editor, on)),
        { keywords: 'spacing guides padding margin inspector overlay' },
      ),
    ),
  );

  return wrap;
}
