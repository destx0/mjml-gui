import { cssWords } from '../../core/cssWords';
import { best } from '../../core/fuzzy';

/** Classes by name, by what they say, then by what people call that ("round" for a radius), best first. */
export const searchClasses = <C extends { name: string; summary: string; decls: Record<string, string> }>(classes: C[], query: string): C[] =>
  best(classes, query.trim().replace(/^\./, ''), (c) => {
    const decls = Object.entries(c.decls);
    return {
      title: c.name,
      detail: `${c.name.replace(/[-_]/g, ' ')} ${c.summary} ${decls.map(([k, v]) => `${k} ${v}`).join(' ')}`,
      keywords: decls.map(([k]) => cssWords(k)).join(' '),
    };
  });
