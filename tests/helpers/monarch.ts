/**
 * Our grammars run by Monaco's own Monarch, without an editor: what each piece
 * of a source is called.
 */
import { compile } from 'monaco-editor/esm/vs/editor/standalone/common/monarch/monarchCompile.js';
import { MonarchTokenizer } from 'monaco-editor/esm/vs/editor/standalone/common/monarch/monarchLexer.js';
import { TokenizationRegistry } from 'monaco-editor/esm/vs/editor/common/languages.js';
import { stylesheetGrammar } from '../../src/codeEditor/grammar/css';
import { markupGrammar } from '../../src/codeEditor/grammar/markup';

export type Language = 'mah' | 'html' | 'css' | 'scss';

const languages: any = {
  languageIdCodec: { encodeLanguageId: () => 1 },
  getLanguageIdByMimeType: () => undefined,
  getLanguageIdByLanguageName: (name: string) => name,
  isRegisteredLanguageId: () => true,
  requestBasicLanguageFeatures: () => undefined,
};
const configuration: any = { getValue: () => 20000, onDidChangeConfiguration: () => ({ dispose() {} }) };

const made = new Map<Language, any>();
function tokenizer(language: Language): any {
  if (!made.has(language)) {
    const grammar = language === 'css' || language === 'scss' ? stylesheetGrammar({ sass: language === 'scss' }) : markupGrammar();
    const t = new (MonarchTokenizer as any)(languages, {}, language, (compile as any)(language, grammar), configuration);
    made.set(language, t);
    (TokenizationRegistry as any).register(language, t);
    if (language === 'mah' || language === 'html') tokenizer('css');
  }
  return made.get(language);
}

/** `[text, name]` of each token; without the language Monaco adds at the end of a name. */
export function tokensOf(src: string, language: Language = 'mah'): [string, string][] {
  const t = tokenizer(language);
  let state = t.getInitialState();
  const out: [string, string][] = [];
  for (const line of src.split('\n')) {
    const { tokens, endState } = t.tokenize(line, true, state);
    state = endState;
    tokens.forEach((x: any, i: number) => {
      const text = line.slice(x.offset, tokens[i + 1]?.offset ?? line.length);
      if (text.trim()) out.push([text, x.type.replace(/\.(mah|html|css|scss)$/, '')]);
    });
  }
  return out;
}

/** The name of the token that `text` is (the first with exactly that text), or of the one it is in. */
export const nameOf = (tokens: [string, string][], text: string): string | undefined => (tokens.find((t) => t[0].trim() === text) ?? tokens.find((t) => t[0].includes(text)))?.[1];
