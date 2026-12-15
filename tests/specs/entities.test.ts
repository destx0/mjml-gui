import { entityDiagnostics, fixEntities, RULE_BROKEN, RULE_UNFRIENDLY, RULE_UNKNOWN } from '../../src/codeEditor/entities';
import { auditCompiledHtml } from '../../src/compat/htmlAudit';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';

describe('entityDiagnostics', () => {
  test('broken and unsupported entities, with fixes', () => {
    const src = '<p>Hi&nbspthere &copy 2026 &check; &amp;nbsp; &nsbp;</p>';
    const d = entityDiagnostics(src);
    expect(d.map((x) => [x.code, src.slice(x.start, x.end), x.fix?.text])).toEqual([
      [RULE_BROKEN, '&nbsp', '&nbsp;'],
      [RULE_BROKEN, '&copy', '&copy;'],
      [RULE_UNFRIENDLY, '&check;', '&#x2713;'],
      [RULE_BROKEN, '&amp;nbsp;', '&nbsp;'],
      [RULE_UNKNOWN, '&nsbp;', undefined],
    ]);
    expect(d.every((x) => x.severity === 'warning')).toBe(true);
    expect(fixEntities(src)).toBe('<p>Hi&nbsp;there &copy; 2026 &#x2713; &nbsp; &nsbp;</p>');
  });

  test('URLs, CSS, comments and template code are skipped; good entities pass', () => {
    const src = `<style>a::after{content:"&copy"}</style><!-- &nbsp --><a href="x?a=1&copy=2&amp=4"><img src="i.png?x=1&reg=2"></a>{{my.token:default=a &amp b}} $!{x} AT&T &nbsp; &mdash; &rsquo; &#847;&zwnj; <td style="word-break:break-word;">In a word; nbsp; text</td>`;
    expect(entityDiagnostics(src)).toEqual([]);
  });

  test('the demo files have no entity problems', () => {
    const files = MAH_DEMO_FILES;
    Object.keys(files)
      .filter((f) => f.endsWith('.mah'))
      .forEach((f) => expect([f, entityDiagnostics(files[f])]).toEqual([f, []]));
  });

  test('the delivery audit counts them', () => {
    const issues = auditCompiledHtml('<html><body><p>Hi&nbspthere &check;</p></body></html>');
    expect(issues.find((i) => i.id === 'entities')?.text).toBe('2 broken or unsupported HTML entities');
  });
});
