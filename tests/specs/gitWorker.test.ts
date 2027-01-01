/** Git in its worker: the page's side (`gitClient`) against the worker's (`gitServer`), with messages copied as between threads. */
import { describe, expect, test } from 'vitest';
import { readText, writeFile } from '../../src/workspace/fsa';
import { WorkerGone, type WorkerPort } from '../../src/core/workerClient';
import { createGitClient } from '../../src/workspace/gitClient';
import { createGitServer, type GitRequest } from '../../src/workspace/gitServer';
import type { RepoContext } from '../../src/workspace/gitTypes';
import { memRoot } from '../helpers/memoryFsa';

const context: RepoContext = { author: { name: 'Ann', email: 'ann@localhost' } };

function workerFor() {
  const ports: (WorkerPort & { ended?: boolean })[] = [];
  const start = () => {
    const serve = createGitServer((msg) => queueMicrotask(() => port.onmessage?.call(port as any, { data: structuredClone(msg) } as MessageEvent)));
    const port: WorkerPort & { ended?: boolean } = {
      onmessage: null,
      onerror: null,
      // A folder's handle can be sent in the browser; the one of tests is passed as it is.
      postMessage: (msg: GitRequest) => serve(msg.type === 'open' ? { ...structuredClone({ ...msg, root: null }), root: msg.root } : structuredClone(msg)),
      terminate: () => void (port.ended = true),
    };
    ports.push(port);
    return port;
  };
  return { ports, start };
}

const crash = (port: WorkerPort) => port.onerror?.call(port as any, { preventDefault() {} } as ErrorEvent);

describe('Git in a worker', () => {
  test('saves, compares and puts files back, with the way back kept in the worker', async () => {
    const root = memRoot();
    await writeFile(root, 'p/a.vm', 'one\n');
    const { start, ports } = workerFor();
    const call = createGitClient(start).open(root, 'p');
    const oid = (await call('init', ['Start'], context)) as string;
    expect(oid).toMatch(/^[0-9a-f]{40}$/);
    expect(await call('log', [], context)).toMatchObject([{ message: 'Start', author: 'Ann' }]);

    await writeFile(root, 'p/a.vm', 'two\n');
    expect(await call('workingDiff', [], context)).toMatchObject([{ path: 'a.vm', before: 'one\n', after: 'two\n' }]);
    const back = (await call('discard', [], context)) as () => Promise<void>;
    expect(await readText(root, 'p/a.vm')).toBe('one\n');
    await back();
    expect(await readText(root, 'p/a.vm')).toBe('two\n');
    expect(ports.length).toBe(1);
  });

  test('what is versioned and who saves are those of the call', async () => {
    const root = memRoot();
    await writeFile(root, 'a.vm', '1');
    await writeFile(root, 'old/b.vm', '1');
    await writeFile(root, 'notes.txt', '1');
    const call = createGitClient(workerFor().start).open(root, '');
    const scoped = (skipDir?: RegExp): RepoContext => ({ ...context, scope: { track: /\.vm$/, skipDir } });
    const first = await call('init', ['Start'], scoped(/^old$/i));
    expect(await call('filesAt', [first], scoped())).toEqual(['a.vm']);
    expect(await call('status', [], scoped())).toEqual([{ path: 'old/b.vm', state: 'added' }]);
    await call('commitAll', ['More'], { ...scoped(), author: { name: 'Bo', email: 'bo@localhost' } });
    expect(await call('log', [], scoped())).toMatchObject([{ author: 'Bo' }, { author: 'Ann' }]);
  });

  test('an error keeps its code', async () => {
    const root = memRoot();
    await writeFile(root, 'a.vm', '1');
    const call = createGitClient(workerFor().start).open(root, '');
    await call('init', [], context);
    await call('createBranch', ['b'], context);
    await writeFile(root, 'a.vm', '2');
    await expect(call('switchBranch', ['main'], context)).rejects.toMatchObject({ code: 'EDIRTY', message: expect.stringMatching(/before switching/) });
  });

  test('a worker that crashes is replaced; one that never starts leaves Git to the page', async () => {
    const root = memRoot();
    await writeFile(root, 'a.vm', '1');
    const { start, ports } = workerFor();
    const client = createGitClient(start);
    const call = client.open(root, '');
    await call('init', [], context);
    const running = call('log', [], context);
    await Promise.resolve();
    crash(ports[0]);
    await expect(running).rejects.toThrow(WorkerGone);
    expect(ports[0].ended).toBe(true);
    expect(await call('log', [], context)).toHaveLength(1);
    expect([ports.length, client.failed]).toEqual([2, false]);

    const dead: WorkerPort = { onmessage: null, onerror: null, postMessage() {}, terminate() {} };
    const none = createGitClient(() => dead);
    const lost = none.open(root, '')('log', [], context);
    await Promise.resolve();
    crash(dead);
    await expect(lost).rejects.toMatchObject({ started: false });
    expect(none.failed).toBe(true);
  });
});
