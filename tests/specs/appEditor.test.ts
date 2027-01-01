/** The app's own editor object, and GrapesJS taking it over when an email opens. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import grapesjs, { type Editor } from 'grapesjs';
import { createAppEditor, handOver, isAppOnly } from '../../src/app/appEditor';
import mahmail from '../../src';
import { getMahState } from '../../src/mah/editor/state';
import { createSession } from '../../src/workspace/session';
import { createWorkspace } from '../../src/workspace/workspace';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

let host: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="gjs"></div>';
  host = document.getElementById('gjs')!;
});
afterEach(() => void (document.body.innerHTML = ''));

const takeOver = (editor: Editor) => grapesjs.init({ into: editor, onModules: handOver, container: host, autorender: false });

describe('before GrapesJS', () => {
  it('runs and stops the pages’ commands, with their events', () => {
    const editor = createAppEditor(host);
    const heard: string[] = [];
    editor.on('command:run:page', () => heard.push('run'));
    editor.on('command:stop:page', () => heard.push('stop'));
    const run = vi.fn(() => 'handle');
    editor.Commands.add('page', { run, stop: () => 'gone' });
    expect(editor.runCommand('page')).toBe('handle');
    expect(editor.Commands.isActive('page')).toBe(true);
    // On already: only `force` runs it again.
    editor.runCommand('page');
    editor.runCommand('page', { force: true } as never);
    expect(run).toHaveBeenCalledTimes(2);
    editor.stopCommand('page');
    editor.stopCommand('page');
    expect(editor.Commands.isActive('page')).toBe(false);
    expect(heard).toEqual(['run', 'run', 'stop']);
  });

  it('asks for the editor when one of its commands is run', () => {
    const missing = vi.fn(() => 'later');
    const editor = createAppEditor(host, missing);
    expect(editor.runCommand('core:undo')).toBe('later');
    expect(missing).toHaveBeenCalledWith('core:undo', {});
  });
});

describe('GrapesJS takes it over', () => {
  it('is the same object, with its listeners, commands and what is on', () => {
    const editor = createAppEditor(host);
    const { Commands } = editor;
    const [heard, once, dropped] = [vi.fn(), vi.fn(), vi.fn()];
    editor.on('a b', heard);
    editor.once('a', once);
    editor.on('a', dropped);
    editor.Commands.add('page', { run: () => 1, stop: () => 2 });
    editor.runCommand('page');

    const full = takeOver(editor);
    expect(full).toBe(editor);
    expect(isAppOnly(editor)).toBe(false);
    expect(editor.UndoManager).toBeTruthy();
    editor.off('a', dropped);
    editor.trigger('a', 1);
    editor.trigger('a', 2);
    editor.trigger('b', 3);
    expect(heard).toHaveBeenCalledTimes(3);
    expect(once).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();

    expect(editor.Commands.isActive('page')).toBe(true);
    expect(editor.stopCommand('page')).toBe(2);
    // Kept from before: it goes to the same place.
    Commands.add('later', () => 'ran');
    expect(editor.runCommand('later')).toBe('ran');
    expect(Commands.has('core:undo')).toBe(true);
    editor.destroy();
  });
});

describe('a project under a page', () => {
  it('is open with its file, and only on the canvas once it is looked at', async () => {
    const editor = createAppEditor(host);
    const loadEditor = vi.fn(async () => void (isAppOnly(editor) && grapesjs.init({ into: editor, onModules: handOver, container: host, plugins: [mahmail] })));
    const session = createSession(editor, { loadEditor });
    const root = memRoot();
    const project = await createWorkspace(root, () => ({ name: 'T', email: 't@example.com' })).createProject('Shop');
    session.useWorkspace(root);
    await session.openProject(project.id, undefined, { later: true });
    const email = (await project.emails())[0];
    expect(session.state.file).toEqual({ kind: 'email', name: email });
    expect(session.isWaiting()).toBe(true);
    expect(loadEditor).not.toHaveBeenCalled();
    // Nothing on the canvas: nothing to save over the file.
    const before = await project.readEmail(email);
    await session.flush();
    expect(await project.readEmail(email)).toBe(before);
    expect(await session.checkExternal()).toBe(false);

    await session.showCanvas();
    expect(session.isWaiting()).toBe(false);
    expect(getMahState(editor)?.path).toBe(`emails/${email}`);
    expect(session.readCanvas().trim().length).toBeGreaterThan(50);
    expect(loadEditor).toHaveBeenCalled();
    editor.destroy();
  });
});
