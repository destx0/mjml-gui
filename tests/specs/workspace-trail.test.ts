/**
 * Breadcrumbs: a component opened from an email (or another component)
 * remembers where it came from; going back re-selects the use you left.
 */
import grapesjs, { Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { registerSass } from '../../src/mah';
import { createSession, Session } from '../../src/workspace/session';
import { backTo, indexPath, openFromHere, renameInTrail, trailTo } from '../../src/workspace/trail';
import { memRoot } from '../helpers/memoryFsa';
import { createProjectVersions } from '../../src/workspace/ui/projectVersions';
import { createTopbar } from '../../src/workspace/ui/topbar';

registerSass(sass);
vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

describe('trailTo', () => {
  const email = { kind: 'email' as const, name: 'Welcome.mah' };
  const card = { kind: 'component' as const, name: 'FeatureCard.mah' };
  const icon = { kind: 'component' as const, name: 'IconCard.mah' };
  test('grows from the open file; opening a file already in the trail goes back to it', () => {
    expect(trailTo(card, email, [], [0, 2])).toEqual([{ ...email, select: [0, 2] }]);
    expect(trailTo(icon, card, [email])).toEqual([email, card]);
    expect(trailTo(card, icon, [email, card])).toEqual([email]);
    expect(trailTo(card, null, [email])).toEqual([]);
  });
});

describe('session trail', () => {
  let editor: Editor;
  let session: Session;

  beforeAll(async () => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    session = createSession(editor);
    session.useWorkspace(memRoot() as any);
    const project = await session.state.workspace!.createProject('Trail');
    await session.openProject(project.id, { kind: 'email', name: 'Welcome.mah' });
  });
  afterAll(() => editor.destroy());

  test('open a component from the email, then go back to the use you left', async () => {
    expect(session.state.file).toEqual({ kind: 'email', name: 'Welcome.mah' });
    expect(session.state.trail).toEqual([]);
    const use = (editor.getWrapper() as any).findType('mahl-include').find((c: any) => c.get('mahTag') === 'FeatureCard');
    editor.select(use);
    const path = indexPath(use)!;

    await openFromHere(editor, session, { kind: 'component', name: 'FeatureCard.mah' });
    expect(session.state.file).toEqual({ kind: 'component', name: 'FeatureCard.mah' });
    expect(session.state.trail).toEqual([{ kind: 'email', name: 'Welcome.mah', select: path }]);

    // Deeper, then a rename keeps the trail's names right.
    await openFromHere(editor, session, { kind: 'component', name: 'IconCard.mah' });
    expect(session.state.trail.map((t) => t.name)).toEqual(['Welcome.mah', 'FeatureCard.mah']);
    renameInTrail(session, 'component', 'FeatureCard.mah', 'Card.mah');
    expect(session.state.trail.map((t) => t.name)).toEqual(['Welcome.mah', 'Card.mah']);
    renameInTrail(session, 'component', 'Card.mah', 'FeatureCard.mah');

    await backTo(editor, session, 0);
    expect(session.state.file).toEqual({ kind: 'email', name: 'Welcome.mah' });
    expect(session.state.trail).toEqual([]);
    const selected = editor.getSelected() as any;
    expect(selected?.get('mahTag')).toBe('FeatureCard');
    expect(indexPath(selected)).toEqual(path);
  });

  test('the top bar shows the trail; clicking a crumb goes back', async () => {
    const bar = createTopbar(editor, session, createProjectVersions(editor, session));
    const host = editor.Panels.getPanel('commands')!.view!.el as HTMLElement;
    const crumbs = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.mjws-trail-step'));
    await openFromHere(editor, session, { kind: 'component', name: 'FeatureCard.mah' });
    await openFromHere(editor, session, { kind: 'component', name: 'IconCard.mah' });
    bar.paint();
    expect(crumbs().map((b) => b.textContent)).toEqual(['Welcome.mah', 'FeatureCard.mah']);
    expect(crumbs()[1].title).toBe('Back to FeatureCard.mah');
    expect((host.querySelector('.mjws-trail') as HTMLElement).hidden).toBe(false);
    crumbs()[1].click();
    await new Promise((r) => setTimeout(r, 50));
    expect(session.state.file).toEqual({ kind: 'component', name: 'FeatureCard.mah' });
    bar.paint();
    expect(crumbs().map((b) => b.textContent)).toEqual(['Welcome.mah']);
    crumbs()[0].click();
    await new Promise((r) => setTimeout(r, 50));
    bar.paint();
    expect(session.state.file).toEqual({ kind: 'email', name: 'Welcome.mah' });
    expect(crumbs()).toEqual([]);
    expect((host.querySelector('.mjws-trail') as HTMLElement).hidden).toBe(true);
  });

  test('a file picked from the file list starts a fresh trail', async () => {
    await openFromHere(editor, session, { kind: 'component', name: 'Footer.mah' });
    expect(session.state.trail).toHaveLength(1);
    await session.openFile({ kind: 'component', name: 'IconStat.mah' });
    expect(session.state.trail).toEqual([]);
  });
});
