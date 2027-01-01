/**
 * The files an open `.mah` file uses, for one-click switching in the code
 * view: the stylesheets it links (and what those `@import`, nested
 * under them) and the components it places.
 *
 * Pure: it reads only the source and a path → text map (`session.mahFiles()`).
 */
import { componentCandidates, resolvePath } from '../mah/include';
import { cssImports, styleFile } from '../mah/styles';

export interface RelatedStylesheet {
  /** Project path, e.g. `styles/tokens.css`. */
  path: string;
  /** The stylesheet that imports it; null when the file links it directly. */
  via: string | null;
  /** 0 = linked from the file, 1 = imported by a linked sheet, … */
  depth: number;
}

export interface RelatedComponent {
  /** Tag name, e.g. `IconStat`. */
  name: string;
  /** Project path, e.g. `components/IconStat.mah`. */
  path: string;
  /** How many times the file places it. */
  count: number;
}

export interface RelatedFiles {
  stylesheets: RelatedStylesheet[];
  components: RelatedComponent[];
}

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : null;
};

export function relatedFiles(path: string, src: string, files: Record<string, string | undefined>): RelatedFiles {
  const exists = (p: string) => typeof files[p] === 'string';
  const markup = src.replace(/<!--[\s\S]*?-->/g, '');

  /* ---------------- stylesheets: links, then their imports (depth first) ---------------- */
  const stylesheets: RelatedStylesheet[] = [];
  const seen = new Set<string>();
  const visit = (sheet: string, via: string | null, depth: number) => {
    if (seen.has(sheet) || depth > 8) return;
    seen.add(sheet);
    stylesheets.push({ path: sheet, via, depth });
    for (const { target } of cssImports(files[sheet] || '')) {
      const found = resolvePath(sheet, target);
      exists(found) && visit(found, sheet, depth + 1);
    }
  };
  for (const m of Array.from(markup.matchAll(/<link\b[^>]*>/gi))) {
    const tag = m[0];
    if (!/stylesheet/i.test(attr(tag, 'rel') || '')) continue;
    const href = attr(tag, 'href');
    if (!href || /^[a-z]+:\/\//i.test(href)) continue;
    const found = styleFile(resolvePath(path, href), exists);
    exists(found) && visit(found, null, 0);
  }

  /* ---------------- components: `<IconStat …>` and `<include src="…">` ---------------- */
  const byPath = new Map<string, RelatedComponent>();
  const add = (name: string, target: string | undefined) => {
    if (!target || target === path) return;
    const hit = byPath.get(target);
    if (hit) hit.count++;
    else byPath.set(target, { name, path: target, count: 1 });
  };
  for (const m of Array.from(markup.matchAll(/<([A-Z][\w-]*)(?=[\s/>])/g))) add(m[1], componentCandidates(path, m[1]).find(exists));
  for (const m of Array.from(markup.matchAll(/<include\b[^>]*>/gi))) {
    const ref = attr(m[0], 'src');
    if (!ref) continue;
    const target = resolvePath(path, ref);
    add(target.slice(target.lastIndexOf('/') + 1).replace(/\.mah$/, ''), exists(target) ? target : undefined);
  }

  return { stylesheets, components: Array.from(byPath.values()) };
}
