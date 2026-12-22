/**
 * Design panel, nothing selected: the compiled email against inbox limits
 * (Gmail clipping, <style> size, Outlook fills and shapes, images). Filled
 * in once the email compiles.
 */
import type { Editor } from 'grapesjs';
import { cmdGetHtml } from '../core/contracts';
import { resolveCidRefs, toCidImages } from '../exportImages';
import { uiIcon } from '../icons';
import { CLS, h } from '../inspector/fields';
import { loadHtmlAudit } from './loadAudit';
import { renderedScenarios } from '../templating/renderExport';
import { loadProduction } from '../loadProduction';

export function deliverySection(editor: Editor): HTMLElement {
  const sec = h('section', { class: `${CLS}-sec ${CLS}-sec-delivery` });
  sec.innerHTML = `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title" title="The compiled email against Gmail’s 102 KB clipping and 16 KB <style> limits, and what Outlook desktop needs.">${uiIcon('mail')}Delivery</span></div>`;
  const body = h('div', { class: `${CLS}-sec-body ${CLS}-delivery` });
  sec.appendChild(body);
  sec.hidden = true;
  Promise.resolve()
    .then(() => editor.Commands.run(cmdGetHtml))
    .then(async (res: any) => {
      const raw = String(res?.html || '');
      if (!raw) return;
      const [{ productionHtml }, { auditCompiledHtml, sizeSummary }] = await Promise.all([loadProduction(), loadHtmlAudit()]);
      // Measured as it goes out: cleaned up and minified.
      const html = toCidImages(productionHtml(raw)).html;
      const rendered = (await renderedScenarios(editor, raw).catch(() => [])).map((r) => ({ name: r.name, html: toCidImages(productionHtml(r.html)).html }));
      const summary = sizeSummary(html, rendered);
      const issues = auditCompiledHtml(html, { unresolvedCids: resolveCidRefs(html, editor).missing, rendered });
      const line = (icon: 'check' | 'alert' | 'info', text: string, title = '', level = '') => {
        const row = h('div', { class: `${CLS}-src-note`, 'data-level': level || 'info', title });
        row.innerHTML = `${uiIcon(icon)}<span></span>`;
        (row.lastChild as HTMLElement).textContent = text;
        body.appendChild(row);
      };
      line(issues.length ? 'info' : 'check', summary.text, 'Message size (Gmail clips over 102 KB) and <style> size (Gmail drops over 16 KB).');
      issues.forEach((issue) => line(issue.level === 'info' ? 'info' : 'alert', issue.text, issue.detail || '', issue.level === 'info' ? 'info' : 'warn'));
      sec.hidden = false;
    })
    .catch(() => undefined);
  return sec;
}
