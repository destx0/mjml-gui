/** What the code view's completions know of the open project. */
import type { Editor } from 'grapesjs';
import type { CompletionContext } from '../../codeEditor/completions';
import { savedLinks } from '../../inspector/links';
import { getLibraryContext } from '../../library/context';
import { getTemplateDataStore } from '../../templating';
import { type Scenarios, activeData, parseScenarios } from '../../templating/scenarios';
import { scenarioPaths, usedVariables } from '../../templating/tokens';
import { resolveName } from '../../compat/analyze';
import { compatData, featureBySlug, shortClients, targetsFor, verdict } from '../../compat/data';
import { compatSettings } from '../../compat/settings';
import { sourceTags } from '../../codeEditor/sourceTags';
import { assetForCid } from '../../cidAssets';
import { componentTagFor } from '../ast';
import { componentContentAreas, componentLists, componentProps, componentPropSpecs } from '../include';
import { isComponentPath } from '../lower';
import { templateSource } from './source';
import { documentCss } from './canvas';
import { derivedNames } from '../../testData/dataSet';
import { type KnownNames, cssClassNames, cssClassStarts, madeVariables, ownClassNames } from '../../codeEditor/knownNames';
import { type MahDocState, getMahState } from './state';
import { mahTokens, projectStyleClasses } from './tokens';

/** The note a component's file starts with. */
export const aboutComponent = (src: string): string => {
  const note = /^\s*<!--(?!\[)\s*([\s\S]*?)\s*-->/.exec(src)?.[1].replace(/\s+/g, ' ') || '';
  return /^mah-ignore/.test(note) ? '' : note;
};

/** The values `files` give an attribute, most used first. */
export function usedValues(files: Record<string, string>, tag: string, attr: string): string[] {
  const count = new Map<string, number>();
  Object.keys(files).forEach((path) => {
    if (!/\.mah$/.test(path) || !files[path].includes(attr)) return;
    sourceTags(files[path]).forEach((t) => {
      const value = t.name === tag && !t.closing ? t.attrs.find((a) => a.name === attr)?.value : undefined;
      if (value && !/[$#{]/.test(value)) count.set(value, (count.get(value) || 0) + 1);
    });
  });
  return Array.from(count).sort((a, b) => b[1] - a[1]).map(([v]) => v);
}

/** Who doesn't take a CSS property, among the inboxes picked in Compatibility. */
function cssSupport(prop: string) {
  const slug = compatData() ? resolveName(prop) : undefined;
  const feature = slug?.startsWith('css-') ? featureBySlug(slug) : undefined;
  if (!feature) return undefined;
  const targets = targetsFor(compatSettings().families);
  const v = verdict(feature, targets);
  if (v.tier === 'safe' || v.tier === 'unknown') return { ok: true, text: '', missing: false };
  return { ok: false, text: v.no.length ? `Not in ${shortClients(v.no, targets)}` : `Partly in ${shortClients(v.partial, targets)}`, missing: v.tier === 'avoid' };
}

/** Reads `lead.city` in the test data in use. */
function testValues(scenarios: Scenarios | null): CompletionContext['testValue'] {
  if (!scenarios) return undefined;
  const data = activeData(scenarios);
  return (path) => {
    let value: unknown = data;
    for (const key of path.split('.')) {
      if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, key)) return undefined;
      value = (value as Record<string, unknown>)[key];
    }
    return { value, from: scenarios.active };
  };
}

interface FileNames {
  src: string;
  made: string[];
  classes: string[];
  starts: string[];
}
/** What each file says, read again only when it changes. */
const fileNames = new Map<string, FileNames>();
function namesOf(path: string, src: string): FileNames {
  const was = fileNames.get(path);
  if (was?.src === src) return was;
  const css = !path.endsWith('.mah');
  const now = { src, made: css ? [] : madeVariables(src), classes: css ? cssClassNames(src) : ownClassNames(src), starts: css ? cssClassStarts(src) : [] };
  fileNames.set(path, now);
  return now;
}

/** The names the project has, for the hints about those it doesn't. */
export function knownNames(state: MahDocState, scenarios: Scenarios | null): KnownNames {
  const made = new Set(derivedNames(scenarios?.derived ?? ''));
  const classes = new Set<string>();
  const starts = new Set<string>();
  let sheets = false;
  // A stylesheet from elsewhere can have any class.
  let elsewhere = false;
  Object.entries(state.files).forEach(([path, src]) => {
    if (!/\.(mah|s[ac]ss|css)$/i.test(path)) return;
    const n = namesOf(path, src);
    n.made.forEach((v) => made.add(v));
    n.classes.forEach((c) => classes.add(c));
    n.starts.forEach((s) => starts.add(s));
    if (!path.endsWith('.mah')) sheets = true;
    else if (/<link\b[^>]*href\s*=\s*["']?(?:https?:)?\/\//i.test(src)) elsewhere = true;
  });
  // What Sass writes itself (`@each`, `@extend`, mixins) is only in the result.
  if (sheets && !elsewhere) cssClassNames(documentCss(state)).forEach((c) => classes.add(c));
  const data = scenarios?.list.map((s) => s.data).filter((d) => Object.keys(d).length);
  return { ...(sheets && !elsewhere && classes.size ? { classes, classStarts: [...starts] } : {}), ...(data?.length ? { data } : {}), made };
}

export async function completionContext(editor: Editor): Promise<CompletionContext> {
  const state = getMahState(editor);
  if (!state) return {};
  const components = Object.keys(state.files)
    .filter((p) => /^components\/[^/]+\.mah$/.test(p) && p !== state.path)
    .flatMap((p) => {
      const name = componentTagFor(p.slice('components/'.length));
      const src = state.files[p];
      return name ? [{ name, about: aboutComponent(src), props: componentPropSpecs(src), lists: componentLists(src), areas: componentContentAreas(src).map((a) => a.name) }] : [];
    });
  // The props this component already reads, then what the email uses, the test data.
  const seen = new Set<string>();
  const variables: { token: string; detail?: string }[] = [];
  const add = (token: string, detail: string) => !seen.has(token) && (seen.add(token), variables.push({ token, detail }));
  if (isComponentPath(state.path)) {
    const src = state.files[state.path] || '';
    [...componentProps(src), ...componentLists(src).flatMap((l) => l.props)].forEach((p) => add(`{{${p.name}}}`, 'Prop'));
  }
  usedVariables(templateSource(editor), editor).forEach((t) => add(t, 'In this email'));
  (await scenarioPaths(editor)).forEach((p) => add(`$${p}`, 'Test data'));
  const scenarios = parseScenarios(await getTemplateDataStore(editor).load().catch(() => null));
  const { assets: list, assetUrl } = getLibraryContext(editor);
  const assets = list?.() || [];
  return {
    components,
    classes: projectStyleClasses(editor).map((c) => ({ name: c.name, summary: c.summary, color: c.background || c.color })),
    colors: mahTokens(editor).colors,
    variables,
    images: [...assets.map((p) => `cid:${p.split('/').pop()!.replace(/\.[^.]+$/, '')}`), ...assets],
    links: savedLinks(editor),
    used: (tag, attr) => usedValues(state.files, tag, attr),
    cssSupport,
    testValue: testValues(scenarios),
    names: knownNames(state, scenarios),
    imageUrl: assetUrl && ((src) => {
      if (/^(https?|data):/i.test(src)) return src;
      const path = /^cid:/i.test(src) ? assetForCid(src, (p) => !!assetUrl(p)) : src.replace(/^\.?\//, '');
      return (path && assetUrl(path)) || '';
    }),
  };
}
