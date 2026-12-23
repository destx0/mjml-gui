/**
 * Studio Windows render worker status & periodic poller.
 */
import { OutlookStatus, RealBackend, fetchOutlookStatus, workerSummary } from '../../clientPreview/realOutlook';
import { REAL_IDS, WORKER_POLL_MS } from './types';
import type { StudioUi } from './ui.svelte';

export interface WorkerStatusDeps {
  ui: StudioUi;
  shownIds: () => string[];
  isClosed: () => boolean;
  onOnlineAgain: () => void;
}

export function createWorkerStatus(deps: WorkerStatusDeps) {
  const { ui, shownIds, isClosed, onOnlineAgain } = deps;
  const { settings } = ui;

  let olStatus: OutlookStatus | null = null;
  let checking = false;

  const paintWorker = () => {
    ui.worker = checking ? { state: 'unknown', text: 'Checking…', title: 'Asking the worker on this PC', busy: true } : { ...workerSummary(olStatus), busy: false };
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
