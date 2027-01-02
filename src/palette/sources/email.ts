/** The email editor: elements, classes, tokens, the views around the canvas, its code and exports. */
import { keep } from '../../core/fuzzy';
import { cmdCut } from '../../mah/editor/logicEdit';
import type { Component, Editor } from 'grapesjs';
import { projectSettings } from '../../library/projectSettings';
import { CANVAS_SCALE_PRESETS, getCanvasScale, getCurrentCanvasWidth, setCanvasScale, setCustomWidth } from '../../canvasResize';
import { clientIcon } from '../../clientPreview/clientIcons';
import { CLIENT_VARIANTS, getClientPreview, setClientPreview } from '../../clientPreview';
import { arrange } from '../../clientPreview/emulators';
import { getCodeDock, isCodeMode, setCodeMode } from '../../codeEditor/codeMode';
import { cmdCopyHtml, cmdDownloadHtml, cmdDownloadSource, cmdDownloadVm } from '../../commands/exportMenu';
import { openLintRules } from '../../compat/lintRules';
import { cmdClasses, cmdExportCases, cmdExportEml, cmdExportMenu, cmdImportCases, cmdPreview, cmdInspectPick, cmdShareReview } from '../../core/contracts';
import { PaletteItem, PaletteStep, providePlace } from '../../core/palette';
import { picturesOff, setPicturesOff } from '../../clientPreview/pictures';
import { isDarkPreview, setDarkPreview } from '../../darkMode';
import { WIDTH_PRESETS } from '../../deviceBar/presets';
import { UiIconName, uiIcon } from '../../icons';
import { getMahState, isMahActive } from '../../mah/editor/state';
import { readAttr, setAttrs } from '../../mah/editor/attrs';
import { losesBlocks } from '../../mah/editor/boardGuard';
import { T } from '../../mah/editor/convert';
import { goToScope } from '../../inspector/deviceStrip';
import { RAIL_EDGES } from '../../inspector/rail';
import { SCOPES, getResponsive } from '../../responsive';
import { appPreferences, pref } from '../../settings/preferences';
import { openConditions } from '../../mah/editor/conditions';
import { compareFlags, textFlags } from '../../mah/editor/textFlags';
import { tagOfFile } from '../../mah/variants';
import { askNewVariant, family, familyOfUse, onBoard, showVariants } from '../../mah/editor/variants';
import { ownerOf } from '../../mah/editor/componentEdit';
import { canExtractMah, createMahComponentFrom, extractRange } from '../../mah/editor/extract';
import { cmdJoin, cmdMove, joinOptions } from '../../mah/editor/drag';
import { insertBlock } from '../../mah/editor/keys';
import { editTogether, textsOf } from '../../mah/editor/textsTogether';
import { canReplaceWith, canUngroup, group, groupable, keeps, replaceWith, ungroup } from '../../mah/editor/arrange';
import { GROUPS, listElements } from '../../ui/elements/catalog';
import { peekElement } from '../../ui/elements/peek';
import { addMahBranch, branchNames, directiveBlock, directiveKind, setDirectiveCode, unwrapMahBlock, variablePaths, wrapMahBlock, wrapRange } from '../../mah/editor/logic';
import { projectStyleClasses } from '../../mah/editor/tokens';
import { getTemplateDataStore } from '../../templating';
import { parseScenarios } from '../../templating/scenarios';
import { insertVariable, newVariableRow, variableMenuItems } from '../../templating/tokens';
import { getShell } from '../../ui/shellRef';
import { openSwitcher } from '../../ui/switcher';
import { buildWorkspaceSwitcherOptions } from '../../ui/views/SwitcherPanel';
import type { Session } from '../../workspace/session';
import { lastFound, openFind } from '../../ui/find';
import { toast } from '../../workspace/ui/kit';
import { bind, flip } from '../catalog';
import { spaceHeld } from '../keys';
import { grouped } from '../results';
import { askStep } from '../steps';
import { findRule } from '../../codeEditor/classLinks';
import { inspectCommands } from './inspect';
import { codeCaret } from './monaco';
import type { Openers } from './open';

const TYPE_ICON: Record<string, UiIconName> = {
  [T.box]: 'tSection',
  [T.row]: 'tTable',
  [T.col]: 'tColumn',
  [T.btn]: 'tButton',
  [T.include]: 'component',
  [T.prim]: 'blocks',
  [T.slot]: 'component',
  [T.directive]: 'logic',
  [T.text]: 'tText',
};
const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Shows an element in the canvas and selects it. */
function reveal(editor: Editor, cmp: Component) {
  editor.select(cmp);
  (cmp.getEl?.() as HTMLElement | undefined)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

/** Every element, as the document nests them. */
function elements(editor: Editor): PaletteItem[] {
  const out: PaletteItem[] = [];
  const type = (c: Component) => String(c.get('type') || '');
  const walk = (cmp: Component, depth: number, section: string) => {
    cmp.components().models.forEach((c: Component) => {
      // What a component draws isn't yours, but what you put in its slots is.
      if (c.get('mahFrozen') || type(c) === T.slot) return walk(c, depth, section);
      if (c.get('mahInline') || type(c) === 'textnode' || out.length > 3000) return;
      const kind = type(c);
      const el = c.getEl?.() as HTMLElement | undefined;
      const words = cut(squeeze((el?.textContent || '').replace(/<!--[\s\S]*?(-->|$)/g, ' ')), 90);
      if (kind === T.directive && /^#(end|else)\b/.test(words)) return;
      const name = c.getName() || String(c.get('mahTag') || kind);
      const own = kind === T.text || kind === T.btn;
      const img = c.get('mahTag') === 'img' ? readAttr(c, 'alt') || readAttr(c, 'src') : '';
      const title = own && words ? words : img || name;
      const top = depth ? section : name;
      out.push({
        id: `el:${c.getId()}`,
        title,
        detail: title === name ? (own || kind === T.directive ? undefined : words || undefined) : name,
        icon: c.get('mahTag') === 'img' ? 'tImage' : TYPE_ICON[kind] || 'blocks',
        keywords: `${c.get('mahTag') || ''} ${readAttr(c, 'class') || ''} ${own ? '' : words.slice(0, 60)}`,
        value: depth ? top : undefined,
        run: () => reveal(editor, c),
      });
      // A text's own pieces aren't places.
      if (!own && kind !== T.prim) walk(c, depth + 1, top);
    });
  };
  const root = editor.getWrapper();
  root && walk(root, 0, '');
  return out;
}

const classList = (cmp: Component) => (readAttr(cmp, 'class') || '').split(/\s+/).filter(Boolean);
function toggleClass(cmp: Component, name: string) {
  const now = classList(cmp);
  setAttrs(cmp, { class: (now.indexOf(name) >= 0 ? now.filter((c) => c !== name) : now.concat(name)).join(' ') });
}
const swatchesOf = (c: { color?: string; background?: string }) => (c.background || c.color ? [c.background || c.color!, ...(c.background && c.color ? [c.color] : [])] : undefined);

export function provideEmail(editor: Editor, session: Session, open: Openers): () => void {
  const selected = () => editor.getSelected() || null;
  const run = (cmd: string, opts?: Record<string, unknown>) => () => editor.runCommand(cmd, opts);

  /** Canvas or code on the whole page. With Space held, the switcher asks (Space+Tab, like Alt+Tab). */
  const switchMode = () => {
    const on = isCodeMode(editor);
    if (!spaceHeld()) return setCodeMode(editor, !on);
    // From the code, Space wrote itself before Tab came.
    getCodeDock(editor)?.dropSpace();
    const canvas = { id: 'canvas', label: 'Canvas', icon: 'mail' as const };
    const code = { id: 'code', label: 'Code', icon: 'code' as const };
    const preview = { id: 'preview', label: 'Preview', icon: 'eye' as const };
    const rich = buildWorkspaceSwitcherOptions();
    const modes = on ? [code, canvas, preview] : [canvas, code, preview];
    openSwitcher(
      rich ? modes : on ? [code, canvas] : [canvas, code],
      (id) => {
        if (id === 'preview') editor.runCommand(cmdPreview);
        else {
          if (editor.Commands.isActive(cmdPreview)) editor.stopCommand(cmdPreview);
          setCodeMode(editor, id === 'code');
        }
      },
      rich,
    );
  };

  /** Where a variable goes: the text being typed (canvas or code), else the selected text, else the clipboard. */
  function variableTarget(): { where: string; insert: (text: string) => void } {
    const code = codeCaret();
    if (code) return { where: 'Into the code', insert: code };
    const doc = editor.Canvas?.getDocument?.();
    const active = doc?.activeElement as HTMLElement | null;
    const sel = doc?.getSelection?.();
    if (doc && active?.isContentEditable && sel?.rangeCount) {
      const range = sel.getRangeAt(0).cloneRange();
      return {
        where: 'Where you were typing',
        insert: (text) => {
          active.focus();
          const now = doc.getSelection();
          now?.removeAllRanges();
          now?.addRange(range);
          insertVariable(doc, text);
        },
      };
    }
    const cmp = selected();
    if (cmp && cmp.get('type') === T.text && !cmp.get('mahFrozen'))
      return {
        where: 'At the end of the selected text',
        insert: (text) => {
          const kids = cmp.components();
          if (kids.length) kids.add({ type: 'textnode', content: text } as any);
          else cmp.set('content', `${cmp.get('content') || ''}${text}`);
          (cmp as any).view?.render();
        },
      };
    return { where: 'Copies it', insert: (text) => void navigator.clipboard?.writeText(text).then(() => toast(`Copied ${text}`, { kind: 'done' })) };
  }

  const variableStep = (): PaletteStep => {
    const target = variableTarget();
    return {
      title: 'Add variable',
      placeholder: 'Find one, or type the name of a new one',
      none: 'No variables yet: type a name',
      filtered: true,
      items: async (typed) => {
        let group = '';
        const rows: PaletteItem[] = [];
        (await variableMenuItems(editor, target.insert)).forEach((i) => {
          if (i === 'sep') return;
          if ('heading' in i) return void (group = i.heading);
          rows.push({ id: `variable:${i.label}`, title: i.label, detail: i.key, icon: 'data', group: `${group} · ${target.where.toLowerCase()}`, run: i.run });
        });
        const found = keep(rows, typed.trim().replace(/^\$!?\{?/, ''), (r) => r.title);
        const fresh = newVariableRow(typed, target.insert, rows.map((r) => r.title));
        return fresh ? [...found, fresh] : found;
      },
    };
  };

  /** The elements as rows, each with its picture once the highlight rests on it. */
  const elementRows = (kind: string, run: (id: string) => unknown): PaletteItem[] =>
    listElements(editor).map((i): PaletteItem => ({
      id: `${kind}:${i.id}`,
      title: i.label,
      icon: 'plus',
      iconHtml: !i.component && /^<svg/.test(i.media) ? i.media : uiIcon('component'),
      group: GROUPS.find((g) => g.id === i.group)?.label,
      keywords: i.words,
      run: () => run(i.id),
      peek: (row, list) => peekElement(editor, i, list, row),
    }));

  const insertStep = (): PaletteStep => ({
    title: 'Insert element',
    placeholder: 'Button, image, two columns, a component…',
    items: () => elementRows('insert', (id) => insertBlock(editor, id)),
  });

  const replaceStep = (): PaletteStep => {
    const cmp = selected()!;
    const stays: Record<string, string> = { text: 'Keeps the text', content: 'Keeps what is in it' };
    return {
      title: `Replace ${cut(cmp.getName(), 30)} with`,
      placeholder: 'Heading, button, box, a component…',
      items: () => {
        const rows = elementRows('replace', (id) => replaceWith(editor, cmp, id)).filter((r) => canReplaceWith(editor, cmp, r.id.slice('replace:'.length)));
        const kept = rows.map((r) => ({ ...r, stays: stays[keeps(editor, cmp, r.id.slice('replace:'.length))] }));
        return [...kept.filter((r) => r.stays).map((r) => ({ ...r, group: r.stays })), ...kept.filter((r) => !r.stays)].map(({ stays: _, ...r }) => r);
      },
    };
  };

  const classStep = (): PaletteStep => {
    const cmp = selected()!;
    // Those it had when this opened stay on top, so rows don't jump as they are switched.
    const first = classList(cmp);
    const groupOf = (c: { name: string; category: string }) => (first.indexOf(c.name) >= 0 ? 'On it now' : c.category);
    return {
      title: 'Apply CSS class',
      placeholder: 'Class name, or what it does (14px, bold)',
      items: () => {
        const has = classList(cmp);
        const known = projectStyleClasses(editor);
        const extra = first.filter((n) => !known.some((c) => c.name === n)).map((name) => ({ name, category: 'On it now', summary: 'not in the stylesheets', color: undefined, background: undefined }));
        const all = [...extra, ...known].map(
          (c): PaletteItem => ({
            id: `class:${c.name}`,
            title: c.name,
            detail: c.summary,
            icon: 'style',
            swatches: swatchesOf(c),
            group: groupOf(c),
            checked: has.indexOf(c.name) >= 0,
            keep: true,
            value: has.indexOf(c.name) >= 0 ? 'On' : undefined,
            run: () => toggleClass(cmp, c.name),
          }),
        );
        return grouped(all.filter((i) => i.group === 'On it now').concat(all.filter((i) => i.group !== 'On it now')), (i) => i.group || '');
      },
    };
  };

  /** Around the selection: a condition or a loop, on something the email or its data already has. */
  const wrapStep = (kind: 'if' | 'each') => (): PaletteStep => {
    const blocks = (editor.getSelectedAll() as Component[]).slice();
    const isText = textFlags(editor);
    const code = (x: string) => {
      const ref = /^[$!(]/.test(x) ? x : `$${x}`;
      return kind === 'if' ? `#if(${compareFlags(ref, isText)})` : `#foreach($item in ${ref})`;
    };
    // On the line of a condition (or loop) itself: another one there, not a second one around it.
    const own = blocks.length === 1 ? directiveKind(String(blocks[0].get('mahValue') || '')) : undefined;
    const changes = kind === 'if' ? own === 'if' || own === 'elseif' : own === 'foreach';
    const write = (next: string) => void (changes ? setDirectiveCode(blocks[0], next.replace(/^#\w+/, `#${own}`)) : wrapMahBlock(editor, blocks, next));
    return {
      title: kind === 'if' ? 'Wrap in #if' : 'Wrap in #foreach',
      placeholder: kind === 'if' ? '$member.gold, or a whole condition: $points > 100' : '$orders',
      filtered: true,
      items: async (query) => {
        const q = query.trim();
        const paths = keep(await variablePaths(editor), q.replace(/^\$/, ''), (p) => p);
        const saved = kind === 'if' ? keep(projectSettings(editor).conditions, q, (c) => c.name) : [];
        const named = saved.map((c): PaletteItem => ({ id: `wrap:named:${c.name}`, title: c.name, detail: c.code, icon: 'logic', run: () => write(`#if(${c.code})`) }));
        const rows = paths.slice(0, 60).map((p): PaletteItem => ({ id: `wrap:${p}`, title: `$${p}`, detail: code(p), icon: kind === 'if' ? 'logic' : 'loop', run: () => write(code(p)) }));
        if (q && !paths.some((p) => p === q.replace(/^\$/, ''))) rows.push({ id: 'wrap:own', title: code(q), detail: 'as typed', icon: 'code', run: () => write(code(q)) });
        return rows.length || named.length ? [...named, ...rows] : [{ id: 'wrap:none', title: 'Type a variable, like $member', icon: 'info' }];
      },
    };
  };

  /** Which branch's content stays when the condition goes. */
  const keepStep = (): PaletteStep => ({
    title: 'Remove the condition',
    placeholder: 'Keep the content of',
    items: () => {
      const cmp = selected();
      const block = cmp && directiveBlock(cmp);
      return block ? branchNames(block).map(({ branch, label }): PaletteItem => ({ id: `keep:${branch.cid}`, title: `Keep “${label}”`, detail: String(branch.get('mahValue') || ''), icon: 'logic', run: () => unwrapMahBlock(editor, block.opener, branch) })) : [];
    },
  });

  const joinStep = (): PaletteStep => ({
    title: 'Join with a block next to it',
    placeholder: 'What to make of them',
    items: () => joinOptions(editor).map((o): PaletteItem => ({ id: `join:${o.target.cid}:${o.pick}`, title: o.label, detail: o.detail, icon: 'merge', run: () => editor.runCommand(cmdJoin, o) })),
  });

  const clientStep = (): PaletteStep => {
    const now = getClientPreview(editor);
    return {
      title: 'Preview as an inbox',
      placeholder: 'Gmail, Outlook, Apple Mail…',
      items: () => [
        ...(now ? [{ id: 'client:off', title: 'Back to editing', icon: 'edit' as UiIconName, run: () => setClientPreview(editor, null) }] : []),
        ...arrange(CLIENT_VARIANTS).map(
          (v): PaletteItem => ({ id: `client:${v.id}`, title: v.name, detail: `${v.width} px`, iconHtml: clientIcon(v), group: v.group, checked: now?.id === v.id, run: () => setClientPreview(editor, v.id) }),
        ),
      ],
    };
  };

  const widthStep = (): PaletteStep =>
    askStep({
      title: 'Canvas width',
      now: `${getCurrentCanvasWidth(editor) || '?'} px`,
      placeholder: 'Pixels, like 600',
      check: (t) => (/^\d+(px)?$/.test(t) && parseInt(t, 10) >= 240 && parseInt(t, 10) <= 2000 ? '' : 'A width from 240 to 2000'),
      run: (t) => setCustomWidth(editor, parseInt(t, 10)),
      extra: WIDTH_PRESETS.map((p) => ({ id: `width:${p.width}`, title: `${p.width} px`, detail: p.key.replace(/([A-Z])/g, ' $1').toLowerCase(), icon: 'ruler' as const, checked: getCurrentCanvasWidth(editor) === p.width, run: () => setCustomWidth(editor, p.width) })),
    });

  const scaleText = (m: 'fit' | number) => (m === 'fit' ? 'Fit' : `${Math.round(m * 100)}%`);
  const scaleStep = (): PaletteStep => ({
    title: 'Canvas zoom',
    items: () =>
      (['fit', ...CANVAS_SCALE_PRESETS] as ('fit' | number)[]).map((m) => ({ id: `scale:${m}`, title: scaleText(m), icon: 'search' as const, checked: getCanvasScale(editor) === m, run: () => setCanvasScale(editor, m) })),
  });

  const scenarioStep = (): PaletteStep => ({
    title: 'Preview a data set',
    placeholder: 'Name of the data set',
    items: async () => {
      const all = parseScenarios(await getTemplateDataStore(editor).load());
      const names = all?.list.map((s) => s.name) || [];
      return names.map((name): PaletteItem => ({ id: `scenario:${name}`, title: name, icon: 'data', checked: getShell(editor)?.getRightTab() === 'data' && all!.active === name, run: () => editor.runCommand('mjml-template-preview', { scenario: name }) }));
    },
  });

  /** An email without test data gets its Data tab instead. */
  const exportCases = async () => {
    const saved = parseScenarios(await getTemplateDataStore(editor).load().catch(() => null));
    return editor.runCommand(saved ? cmdExportCases : 'mjml-template-preview', { force: true });
  };

  const commands = (): PaletteItem[] => {
    const cmp = selected();
    const root = editor.getWrapper();
    const el = cmp && cmp !== root && !cmp.get('mahFrozen') ? cmp : null;
    const name = el ? cut(squeeze(el.getName() || ''), 40) : undefined;
    const block = el ? directiveBlock(el) : null;
    const shell = getShell(editor);
    const dock = getCodeDock(editor);
    const um = editor.UndoManager;
    const tab = (id: string) => () => {
      if (shell?.dockHost?.hasPanel(id)) shell.dockHost.activatePanel(id);
      else {
        shell?.setRightOpen(true);
        shell?.setRightTab(id);
      }
    };
    const code = (fn: () => unknown) => () => {
      shell?.setCodeOpen(true);
      return fn();
    };
    /** On the source itself, whatever tab was open. */
    const source = (fn: () => unknown) => code(() => (dock?.showTab('source'), fn()));
    const file = !!session.state.file;
    const owner = el ? (el.get('type') === T.include ? el : ownerOf(el)) : undefined;
    // Of what is selected, else of the component that is open.
    const openTag = tagOfFile(getMahState(editor)?.path || '');
    const kin = owner ? familyOfUse(editor, owner) : openTag ? family(editor, openTag) : undefined;
    const several = editor.getSelectedAll() as Component[];
    const parent = el?.parent();
    /** What one condition or loop can go around, in words. */
    const wraps = el && !losesBlocks(editor, parent) && wrapRange(several) ? (several.length > 1 ? `${several.length} blocks` : name) : undefined;
    /** The code and an inbox's preview have a search of their own. */
    const findable = !isCodeMode(editor) && !getClientPreview(editor);
    const onCanvas = () => !dock?.el.contains(document.activeElement);
    const outlines = editor.Commands.isActive('sw-visibility');
    const alone = editor.Commands.isActive(cmdPreview);
    const dataOn = !!shell?.isPanelVisible('data');
    const sibling = el && parent ? parent.components().models[el.index() + 1] : null;
    return bind({
      'export.menu': run(cmdExportMenu),
      'export.urls': () => editor.runCommand(cmdExportMenu, { checkUrls: true, force: true }),
      'export.copy': run(cmdCopyHtml),
      'export.html': run(cmdDownloadHtml),
      'export.vm': run(cmdDownloadVm),
      'export.eml': run(cmdExportEml),
      'export.emlAll': () => exportCases(),
      'export.source': run(cmdDownloadSource),
      'review.share': run(cmdShareReview),
      'edit.undo': um?.hasUndo?.() && run('core:undo'),
      'edit.redo': um?.hasRedo?.() && run('core:redo'),
      'edit.find': findable && { keyWhen: onCanvas, run: () => openFind(editor) },
      'edit.findReplace': findable && { keyWhen: onCanvas, run: () => openFind(editor, { replace: true }) },
      'edit.findNext': findable && !!lastFound() && { keyWhen: onCanvas, run: () => openFind(editor, { step: 1 }) },
      'edit.findPrev': findable && !!lastFound() && { keyWhen: onCanvas, run: () => openFind(editor, { step: -1 }) },
      'edit.insert': { step: insertStep, deep: true },
      'edit.replace': !!el && several.length === 1 && listElements(editor).some((i) => canReplaceWith(editor, el, i.id)) && { detail: name, step: replaceStep },
      'edit.group': !!el && groupable(editor).length > 0 && { detail: several.length > 1 ? `${several.length} blocks` : name, run: () => group(editor) },
      'edit.ungroup': !!el && several.length === 1 && canUngroup(el) && { detail: name, run: () => ungroup(editor, el) },
      'edit.texts': textsOf(editor).length > 1 && { detail: `${textsOf(editor).length} texts`, run: () => editTogether(editor) },
      'edit.adjust': () => editor.runCommand('mah:adjust', { force: true }),
      'edit.token': { step: variableStep },
      'edit.class': !!el && { detail: name, step: classStep },
      'edit.duplicate': !!el && el.get('copyable') !== false && { detail: name, run: run('tlb-clone') },
      'edit.copy': !!el && { detail: name, run: run('core:copy') },
      'edit.cut': !!el && el.get('removable') !== false && { detail: name, run: run(cmdCut) },
      'edit.paste': !!editor.getModel?.().get('clipboard')?.length && !losesBlocks(editor, parent) && run('core:paste'),
      'edit.delete': !!el && el.get('removable') !== false && { detail: name, danger: true, run: run('core:component-delete') },
      'edit.up': !!el && { detail: name, run: () => editor.runCommand(cmdMove, { to: 'up' }) },
      'edit.down': !!el && { detail: name, run: () => editor.runCommand(cmdMove, { to: 'down' }) },
      'edit.left': !!el && { detail: name, run: () => editor.runCommand(cmdMove, { to: 'left' }) },
      'edit.right': !!el && { detail: name, run: () => editor.runCommand(cmdMove, { to: 'right' }) },
      'edit.join': !!el && joinOptions(editor).length > 0 && { detail: name, step: joinStep },
      'edit.parent': !!parent && { detail: parent.getName(), run: () => reveal(editor, parent) },
      'edit.next': !!sibling && { detail: sibling.getName(), run: () => reveal(editor, sibling) },
      'edit.component':
        several.length > 1
          ? !!extractRange(several) && { detail: `${several.length} blocks`, run: () => createMahComponentFrom(editor, several) }
          : canExtractMah(el) && { detail: name, run: () => createMahComponentFrom(editor, el) },
      'component.newVariant': !!owner && { detail: owner.getName(), run: () => askNewVariant(editor, owner) },
      'component.variants': !!kin && !onBoard(editor) && { detail: kin.root, run: () => showVariants(editor, kin.root) },
      'edit.if': !!wraps && { detail: wraps, step: wrapStep('if') },
      'edit.each': !!wraps && { detail: wraps, step: wrapStep('each') },
      'edit.elseif': block?.kind === 'if' && (() => addMahBranch(editor, el!, 'elseif')),
      'edit.else': block?.kind === 'if' && !block.branches.some((b) => /^#\{?else\}?\b/i.test(String(b.get('mahValue') || '').trim())) && (() => addMahBranch(editor, el!, 'else')),
      'edit.conditions': () => openConditions(editor),
      'edit.unwrap': !!block && (block.branches.length < 2 ? () => unwrapMahBlock(editor, el!) : { step: keepStep }),
      'view.code': !!shell && flip(shell.isCodeOpen(), () => shell.setCodeOpen(!shell.isCodeOpen())),
      'view.design': !!shell && flip(shell.isRightOpen(), () => shell.setRightOpen(!shell.isRightOpen())),
      'view.tabs': !!shell && (() => shell.dockHost.openTabs('right')),
      'view.tabsLeft': !!shell?.dockHost.getPanels().some((p) => shell.dockHost.getPanelSide(p.id) === 'left') && (() => shell.dockHost.openTabs('left')),
      'view.tab.design': !!shell && tab('design'),
      'view.tab.elements': !!shell && tab('elements'),
      'view.find.design': !!shell && (() => (tab('design')(), shell.searchDesign())),
      'view.find.elements': !!shell && tab('elements'),
      ...Object.fromEntries(RAIL_EDGES.map(({ id }) => [`design.rail.${id}`, flip(pref('designRail') === id, () => void appPreferences.set({ designRail: id }))])),
      ...Object.fromEntries(SCOPES.map((scope) => [`design.scope.${scope}`, flip(getResponsive(editor).getScope() === scope, () => (tab('design')(), goToScope(editor, scope)))])),
      'view.tab.data': !!shell && tab('data'),
      'view.tab.classes': !!shell && tab('classes'),
      'view.tab.inspector': !!shell && (() => (shell.isPanelVisible('inspector') ? shell.dockHost.togglePanel('inspector') : tab('inspector')())),
      'view.inspect': !!shell && run(cmdInspectPick),
      ...(shell ? inspectCommands(tab('inspector')) : {}),
      'view.preview': flip(alone, () => (alone ? editor.stopCommand(cmdPreview) : editor.runCommand(cmdPreview))),
      'view.outlines': flip(outlines, () => (outlines ? editor.stopCommand('sw-visibility') : editor.runCommand('sw-visibility'))),
      'view.dark': flip(isDarkPreview(editor), () => setDarkPreview(editor, !isDarkPreview(editor))),
      'view.images': !!getClientPreview(editor) && flip(picturesOff(), () => setPicturesOff(!picturesOff())),
      'view.data': flip(dataOn, () => (dataOn ? editor.stopCommand('mjml-template-preview') : editor.runCommand('mjml-template-preview'))),
      'view.scenario': { step: scenarioStep },
      'view.scenarioNext': () => editor.runCommand('mjml-template-preview', { step: 1, force: true }),
      'view.scenarioPrev': () => editor.runCommand('mjml-template-preview', { step: -1, force: true }),
      'view.dataImport': () => editor.runCommand(cmdImportCases, { force: true }),
      'view.width': { value: `${getCurrentCanvasWidth(editor) || '?'} px`, step: widthStep },
      'view.scale': { value: scaleText(getCanvasScale(editor)), step: scaleStep },
      'view.mobile': () => getResponsive(editor).setTier('mobile'),
      'view.tablet': () => getResponsive(editor).setTier('tablet'),
      'view.desktop': () => getResponsive(editor).setTier('desktop'),
      'view.client': { value: getClientPreview(editor)?.short || 'Off', deep: true, step: clientStep },
      'code.apply': !!dock?.isDirty() && (() => dock.apply()),
      'code.format': !!dock && code(() => dock.format()),
      'code.source': !!dock && code(() => dock.showTab('source')),
      'code.html': !!dock && code(() => dock.showTab('html')),
      'code.full': !!shell && { value: isCodeMode(editor) ? 'Code' : 'Canvas', run: switchMode },
      'code.colors': !!dock && flip(dock.isColorizerEnabled(), () => dock.setColorizerEnabled(!dock.isColorizerEnabled())),
      'code.problems': !!dock && code(() => dock.showProblems()),
      'code.pin': !!dock && file && source(() => dock.bookmarks.toggle(dock.code.getCursorLine())),
      'code.pinNext': !!dock && file && source(() => dock.bookmarks.step(1)),
      'code.pinPrev': !!dock && file && source(() => dock.bookmarks.step(-1)),
      'code.section': !!dock && file && source(() => dock.sections.add()),
      'code.sectionNext': !!dock && file && source(() => dock.sections.step(1)),
      'code.sectionPrev': !!dock && file && source(() => dock.sections.step(-1)),
      'compat.rules': () => openLintRules(editor),
    });
  };

  const classes = (): PaletteItem[] => {
    const files = getMahState(editor)?.files || {};
    const cmp = selected();
    return projectStyleClasses(editor).map((c): PaletteItem => {
      const at = findRule(files, c.name);
      const library = !!at && /^library\//.test(at.path);
      const go = () => at && open.style(session.state.project!.id, at.path.replace(/^library\//, ''), library ? 'library' : 'project', at.line);
      return {
        id: `css:${c.name}`,
        title: `.${c.name}`,
        detail: c.summary,
        icon: 'style',
        swatches: swatchesOf(c),
        value: at ? `${at.path.replace(/^(library\/)?styles\//, '')}:${at.line}` : undefined,
        run: () => (at ? go() : toast(`.${c.name} comes from a rule that is put together, not written out`)),
        actions: () => [
          ...(at ? [{ id: 'go', title: 'Open its rule', icon: 'code' as const, run: go }] : []),
          ...(cmp && cmp !== editor.getWrapper()
            ? [{ id: 'apply', title: classList(cmp).indexOf(c.name) >= 0 ? `Take it off ${cut(cmp.getName(), 40)}` : `Put it on ${cut(cmp.getName(), 40)}`, icon: 'style' as const, run: () => toggleClass(cmp, c.name) }]
            : []),
          { id: 'uses', title: 'Show where it is used', icon: 'target' as const, run: () => editor.runCommand(cmdClasses, { name: c.name, force: true }) },
          { id: 'copy', title: 'Copy the name', icon: 'copy' as const, run: () => navigator.clipboard?.writeText(c.name) },
        ],
      };
    });
  };

  return providePlace({
    id: 'email',
    priority: 30,
    active: () => open.inEmail() && isMahActive(editor),
    commands,
    symbols: () => elements(editor),
    symbolsHint: 'Go to an element: its name, tag, class or text',
    classes,
    classesHint: 'Find a CSS class: opens its rule, → puts it on the selection',
  });
}
