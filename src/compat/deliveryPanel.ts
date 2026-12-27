/**
 * Design panel, nothing selected: the compiled email against inbox limits
 * (Gmail clipping, <style> size, Outlook fills and shapes, images). Filled
 * in once the email compiles.
 */
import type { Editor } from 'grapesjs';
import { cmdGetHtml } from '../core/contracts';
import { idle } from '../core/idle';
import { resolveCidRefs, toCidImages } from '../exportImages';
import { uiIcon } from '../icons';
import { CLS, h } from '../inspector/fields';
import { loadHtmlAudit } from './loadAudit';
import { renderedScenarios } from '../templating/renderExport';
import { loadProduction } from '../loadProduction';

/** `onDone`: it is there to see now. */
export function deliverySection(editor: Editor, onDone?: () => void): HTMLElement {
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-delivery` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title" title="The compiled email against Gmail’s 102 KB clipping and 16 KB <style> limits, and what Outlook desktop needs.">Delivery</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body ${CLS}-delivery` });
  sec.appendChild(body);
  sec.hidden = true;
  const fill = async () => {
    // Compiling and cleaning up the whole email takes a while: once it is open
    // and drawn, a step at a time, and not for a panel that is gone by then.
    await idle();
    if (!sec.isConnected) return;
    const res: any = await editor.Commands.run(cmdGetHtml);
    const raw = String(res?.html || '');
    if (!raw) return;
    const [{ productionHtml }, { auditCompiledHtml, sizeSummary }] = await Promise.all([loadProduction(), loadHtmlAudit()]);
    await idle();
    if (!sec.isConnected) return;
    // Measured as it goes out: cleaned up and minified.
    const clean = productionHtml(raw);
    const html = toCidImages(clean).html;
    const rendered: { name: string; html: string }[] = [];
    for (const r of await renderedScenarios(editor, raw).catch(() => [])) {
      await idle();
      if (!sec.isConnected) return;
      rendered.push({ name: r.name, html: toCidImages(productionHtml(r.html)).html });
    }
    const summary = sizeSummary(html, rendered);
    const issues = auditCompiledHtml(html, { unresolvedCids: resolveCidRefs(clean, editor).missing, rendered });
    const line = (icon: 'check' | 'alert' | 'info', text: string, title = '', level = '') => {
      const row = h('div', { class: `${CLS}-src-note`, 'data-level': level || 'info', title });
      row.innerHTML = `${uiIcon(icon)}<span></span>`;
      (row.lastChild as HTMLElement).textContent = text;
      body.appendChild(row);
    };
    line(issues.length ? 'info' : 'check', summary.text, 'Message size (Gmail clips over 102 KB) and <style> size (Gmail drops over 16 KB).');
    issues.forEach((issue) => line(issue.level === 'info' ? 'info' : 'alert', issue.text, issue.detail || '', issue.level === 'info' ? 'info' : 'warn'));
    sec.hidden = false;
    onDone?.();
  };
  void fill().catch(() => undefined);
  return sec;
}
