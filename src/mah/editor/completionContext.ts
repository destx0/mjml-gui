/** What the code view's completions know of the open project. */
import type { Editor } from 'grapesjs';
import type { CompletionContext } from '../../codeEditor/completions';
import { savedLinks } from '../../inspector/links';
import { getLibraryContext } from '../../library/context';
import { LEAD_FIELDS, SYSTEM_TOKENS, scenarioPaths, usedTokens } from '../../templating/tokens';
import { componentTagFor } from '../ast';
import { componentContentAreas, componentLists, componentProps, componentPropSpecs } from '../include';
import { isComponentPath } from '../lower';
import { templateSource } from './source';
import { getMahState } from './state';
import { mahTokens, projectStyleClasses } from './tokens';

export async function completionContext(editor: Editor): Promise<CompletionContext> {
  const state = getMahState(editor);
  if (!state) return {};
  const components = Object.keys(state.files)
    .filter((p) => /^components\/[^/]+\.mah$/.test(p) && p !== state.path)
    .flatMap((p) => {
      const name = componentTagFor(p.slice('components/'.length));
      const src = state.files[p];
      return name ? [{ name, props: componentPropSpecs(src), lists: componentLists(src), areas: componentContentAreas(src).map((a) => a.name) }] : [];
    });
  // The props this component already reads, then what the email uses, the test data, Marketo's.
  const seen = new Set<string>();
  const variables: { token: string; detail?: string }[] = [];
  const add = (token: string, detail: string) => !seen.has(token) && (seen.add(token), variables.push({ token, detail }));
  if (isComponentPath(state.path)) {
    const src = state.files[state.path] || '';
    [...componentProps(src), ...componentLists(src).flatMap((l) => l.props)].forEach((p) => add(`{{${p.name}}}`, 'Prop'));
  }
  usedTokens(templateSource(editor), editor).forEach((t) => add(t, 'In this email'));
  (await scenarioPaths(editor)).forEach((p) => add(`$${p}`, 'Test data'));
  LEAD_FIELDS.forEach(([field, fallback]) => add(`{{lead.${field}:default=${fallback}}}`, 'Marketo'));
  SYSTEM_TOKENS.forEach((name) => add(`{{system.${name}}}`, 'Marketo'));
  const assets = getLibraryContext(editor).assets?.() || [];
  return {
    components,
    classes: projectStyleClasses(editor).map((c) => ({ name: c.name, summary: c.summary, color: c.background || c.color })),
    colors: mahTokens(editor).colors,
    variables,
    images: [...assets.map((p) => `cid:${p.split('/').pop()!.replace(/\.[^.]+$/, '')}`), ...assets],
    links: savedLinks(editor),
  };
}
