/**
 * The app before an email is open: the editor's events and commands, without
 * the editor. Every page (Projects, Studio, Settings…) is a command on it.
 * GrapesJS takes this same object over when an email opens (`adoptInto`), with
 * what was listening and running: whoever holds it keeps the editor.
 */
import type { Editor } from 'grapesjs';
import { Emitter } from '../../libs/grapesjs-core/src/state/events';

type Run = (editor: Editor, sender: unknown, options: any) => unknown;
type Definition = { run?: Run; stop?: Run; [key: string]: unknown };
type Options = Record<string, any>;

/** What GrapesJS's own command module does, for the commands of the pages. */
class AppCommands {
  private added = new Map<string, Definition | Run>();
  private made = new Map<string, Definition>();
  active: Record<string, unknown> = {};
  /** GrapesJS's own, once it has taken over: everything goes there. */
  private real: Editor['Commands'] | null = null;
  /** A command of the email editor, which isn't here yet. */
  missing: (id: string, options?: Options) => unknown = () => undefined;

  constructor(private editor: Editor) {}

  add(id: string, command: Definition | Run) {
    if (this.real) return this.real.add(id, command as never);
    this.added.set(id, command);
    this.made.set(id, Object.assign(Object.create(typeof command === 'function' ? null : command), typeof command === 'function' ? { run: command } : {}, { id }));
    return this;
  }

  has = (id: string): boolean => (this.real ? this.real.has(id) : this.made.has(id));
  get = (id: string) => (this.real ? this.real.get(id) : this.made.get(id));
  getAll = () => (this.real ? this.real.getAll() : Object.fromEntries(this.made));
  getActive = (): Record<string, unknown> => (this.real ? this.real.getActive() : this.active);
  isActive = (id: string): boolean => Object.prototype.hasOwnProperty.call(this.getActive(), id);

  run = (id: string, options: Options = {}): unknown => {
    if (this.real) return this.real.run(id, options as never);
    const command = this.made.get(id);
    if (!command) return this.missing(id, options);
    if (this.isActive(id) && !options.force) return undefined;
    const { editor } = this;
    editor.trigger(`command:run:before:${id}`, { options });
    if (options.abort) return void editor.trigger(`command:abort:${id}`, { options });
    const result = command.run?.(editor, options.sender || editor, options);
    // Without a stop it's over already.
    if (command.stop) this.getActive()[id] = result;
    this.tell('run', id, result, options);
    return result;
  };

  stop = (id: string, options: Options = {}): unknown => {
    if (this.real) return this.real.stop(id, options as never);
    const command = this.made.get(id);
    if (!command || (!this.isActive(id) && !options.force)) return undefined;
    const { editor } = this;
    editor.trigger(`command:stop:before:${id}`, { options });
    const result = command.stop?.(editor, options.sender || editor, options);
    delete this.getActive()[id];
    this.tell('stop', id, result, options);
    return result;
  };

  private tell(type: 'run' | 'stop', id: string, result: unknown, options: Options) {
    const { editor } = this;
    const data = { id, result, options };
    editor.trigger(`command:${type}:${id}`, data);
    editor.trigger(`command:call:${id}`, { ...data, type });
    editor.trigger(`command:${type}`, data);
    editor.trigger('command:call', { ...data, type });
  }

  /** GrapesJS is here: it gets the commands, and those that are on. */
  handOver(real: Editor['Commands']) {
    this.added.forEach((command, id) => real.add(id, command as never));
    Object.assign(real.getActive(), this.active);
    this.real = real;
  }
}

interface Inside {
  commands: AppCommands;
  events: Emitter;
  container: HTMLElement | null;
}
/** What is behind each of them, until GrapesJS has taken over. */
const inside = new WeakMap<object, Inside>();
const of = (editor: object) => inside.get(editor)!;

class AppEditor {
  get Commands() {
    return of(this).commands;
  }
  on(event: string, callback: (...args: any[]) => void) {
    of(this).events.on(event, callback);
    return this;
  }
  once(event: string, callback: (...args: any[]) => void) {
    of(this).events.once(event, callback);
    return this;
  }
  off(event: string, callback: (...args: any[]) => void) {
    of(this).events.off(event, callback);
    return this;
  }
  sub(event: string, callback: (...args: any[]) => void) {
    this.on(event, callback);
    return () => void this.off(event, callback);
  }
  trigger(event: string, ...args: unknown[]) {
    of(this).events.trigger(event, ...args);
    return this;
  }
  runCommand(id: string, options?: Options) {
    return this.Commands.run(id, options);
  }
  stopCommand(id: string, options?: Options) {
    return this.Commands.stop(id, options);
  }
  /** Nothing to wait for. */
  onReady(callback: (editor: Editor) => void) {
    callback(this as unknown as Editor);
  }
  getContainer() {
    return of(this).container ?? undefined;
  }
  getSelected() {
    return undefined;
  }
  getSelectedAll() {
    return [];
  }
  getEditing() {
    return undefined;
  }
  getWrapper() {
    return undefined;
  }
  select() {
    return this;
  }
  destroy() {
    this.trigger('destroy');
    of(this).events.off();
  }
}

/** The app's editor, with no email editor in it yet. */
export function createAppEditor(container: HTMLElement | null, missing?: AppCommands['missing']): Editor {
  const editor = new AppEditor() as unknown as Editor;
  const events = new Emitter();
  const commands = new AppCommands(editor);
  if (missing) commands.missing = missing;
  inside.set(editor, { commands, events, container });
  return editor;
}

/** No email editor in it: its canvas, blocks and undo aren't there. */
export const isAppOnly = (editor: Editor) => inside.has(editor);

/** GrapesJS, just built on top of `editor`, before its plugins: listeners and commands move in. */
export function handOver(editor: Editor): void {
  const light = of(editor);
  inside.delete(editor);
  const { _events } = light.events;
  // In the order they came, each still found by `off` with the callback it was given.
  Object.entries(_events ?? {}).forEach(([name, handlers]) => handlers.forEach(({ callback }) => editor.on(name as never, callback as never)));
  light.commands.handOver(editor.Commands);
}
