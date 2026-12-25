/** What each code model knows of its project (components, classes, variables…), for completions, hovers and checks. */
import type { CompletionContext } from './completions';

type Read = () => CompletionContext | Promise<CompletionContext>;
const contexts = new WeakMap<object, Read>();

/** Help with `model` from its project's components, classes, colours, images, links and variables. */
export function setCompletionContext(model: object | null | undefined, read: Read): void {
  model && contexts.set(model, read);
}

export async function contextOf(model: object | null | undefined): Promise<CompletionContext> {
  return (model && (await contexts.get(model)?.())) || {};
}
