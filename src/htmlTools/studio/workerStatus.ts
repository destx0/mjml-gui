/**
 * Studio Windows render worker status & periodic poller.
 */
import { OutlookStatus, RealBackend, fetchOutlookStatus, workerSummary } from '../../clientPreview/realOutlook';
import { PageSettings } from '../store';
import { CLS, REAL_IDS, WORKER_POLL_MS } from './types';

export interface WorkerStatusDeps {
  workerLine: HTMLElement;
  getWorker: HTMLElement;
  settings: PageSettings;
  shownIds: () => string[];
  isClosed: () => boolean;
  onOnlineAgain: () => void;
}

export function createWorkerStatus(deps: WorkerStatusDeps) {
  const { workerLine, getWorker, settings, shownIds, isClosed, onOnlineAgain } = deps;

  let olStatus: OutlookStatus | null = null;
  let checking = false;

  const paintWorkerLine = (line: HTMLElement, sum: { state: string; text: string; title: string }, busy: boolean) => {
    const dot = line.firstChild as HTMLElement;
    dot.classList.toggle('is-on', sum.state === 'on');
    dot.classList.toggle('is-off', sum.state === 'off');
    dot.setAttribute('aria-label', sum.text);
    (line.querySelector(`.${CLS}-worker-text`) as HTMLElement).textContent = sum.text;
    line.title = sum.title;
    busy ? (line.dataset.busy = '') : delete line.dataset.busy;
  };

  const paintWorker = () => {
    const sum = checking ? { state: 'unknown', text: 'Checking…', title: 'Asking the worker on this PC' } : workerSummary(olStatus);
    paintWorkerLine(workerLine, { ...sum, text: `Windows · ${sum.text}` }, checking);
    getWorker.hidden = sum.state === 'on';
  };

  const wants = (backend: RealBackend) =>
    settings.view === 'one' ? REAL_IDS[settings.current]?.backend === backend : shownIds().some((id) => REAL_IDS[id]?.backend === backend);

  const checkWorker = async () => {
    if (checking) return;
    checking = true;
    paintWorker();
    const was = olStatus?.online;
    const st = await fetchOutlookStatus(true);
    if (isClosed()) return;
    olStatus = st;
    checking = false;
    paintWorker();
    if (st.online && was === false && wants('worker')) onOnlineAgain();
  };

  const poll = window.setInterval(() => {
    if (isClosed()) return;
    if (!checking && wants('worker')) void checkWorker();
  }, WORKER_POLL_MS);

  const markOffline = () => {
    olStatus = { online: false, engines: { word: false, outlook: false } };
    paintWorker();
  };

  return {
    getStatus: () => olStatus,
    markOffline,
    paintWorker,
    checkWorker,
    wants,
    dispose: () => clearInterval(poll),
  };
}
