/**
 * @jest-environment node
 */
/**
 * Phase 4: one-way MJML → .mah importer (individual emails and whole legacy projects).
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import * as sass from 'sass';
import { compileMah, compileMahSource, formatMah, registerSass } from '../../src/mah';
import { importMjmlToMah, presetsToScss } from '../../src/mah/importMjml';
import { darkModeCss, parseDarkCss } from '../../src/darkMode';
import { velocity } from '../../src/templating/velocity';
import { createWorkspace } from '../../src/workspace/workspace';
import { DEMO_BRAND_COLORS, DEMO_DATA, DEMO_EMAIL, DEMO_FOOTER, DEMO_FOOTER_NAME, DEMO_PRESETS } from '../../src/workspace/demoEmail';
import { memRoot } from '../helpers/memoryFsa';

registerSass(sass);

const memHost = (files: Record<string, string>) => ({ readFile: (p: string) => files[p] });

describe('MJML → .mah importer', () => {
  test('converts standard MJML to canonical .mah that compiles cleanly', () => {
    const mjml = `<mjml>
  <mj-head>
    <mj-title>Spring Sale</mj-title>
    <mj-preview>Save 30% this week</mj-preview>
    <mj-breakpoint width="480px" />
    <mj-attributes>
      <mj-all font-family="Arial, sans-serif" />
      <mj-class name="lead" font-size="18px" line-height="26px" color="#333333" />
    </mj-attributes>
    <mj-style>
      .muted { color: #666666; }
    </mj-style>
  </mj-head>
  <mj-body width="600px" background-color="#f4f5f7">
    <mj-section background-color="#ffffff" padding="24px">
      <mj-column>
        <mj-image src="https://example.com/hero.png" width="552px" alt="Hero" href="https://example.com" fluid-on-mobile="true" />
        <mj-text mj-class="lead">Hello \${firstName}, welcome!</mj-text>
        <mj-divider border-width="2px" border-color="#e5e7eb" padding="16px 0" />
        <mj-button href="https://example.com/shop" background-color="#2563eb" color="#ffffff" border-radius="6px" width="220px" align="center" inner-padding="12px 24px">Shop now</mj-button>
      </mj-column>
    </mj-section>
    <mj-section padding="16px">
      <mj-column width="50%">
        <mj-text>Left column</mj-text>
      </mj-column>
      <mj-column width="50%">
        <mj-text>Right column</mj-text>
      </mj-column>
    </mj-section>
    <mj-section>
      <mj-column>
        <mj-spacer height="32px" />
        <mj-social icon-size="28px" inner-padding="0 12px 0 0" align="center">
          <mj-social-element name="facebook" src="cid:fb" href="https://fb.com"></mj-social-element>
          <mj-social-element name="youtube" src="cid:yt" href="https://yt.com"></mj-social-element>
        </mj-social>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`;

    const res = importMjmlToMah(mjml);
    expect(res.warnings).toEqual([]);
    expect(formatMah(res.mah)).toBe(res.mah);
    expect(res.mah).toContain('<title>Spring Sale</title>');
    expect(res.mah).toContain('<meta name="preheader" content="Save 30% this week">');
    expect(res.mah).toContain('stack-at="480px"');
    expect(res.mah).toContain('class="lead"');
    expect(res.mah).toContain('<btn');
    expect(res.mah).toContain('<row>');
    expect(res.mah).toContain('<col width="50%">');
    expect(res.mah).toContain('.fluid-mobile');

    const compiled = compileMahSource(res.mah, { path: 'emails/Sale.mah', host: memHost({}) });
    expect(compiled.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
    expect(compiled.html).toContain('Save 30% this week');
    expect(compiled.html).toContain('Hello ${firstName}, welcome!');
    expect(compiled.html).toContain('Shop now');
    expect(compiled.html).toContain('Left column');
    expect(compiled.html).toContain('Right column');
  });

  test('converts Velocity logic wrappers, leading directives and dark mode settings', () => {
    const darkStyle = darkModeCss({ scheme: 'light dark', background: '#111111', surface: '#1e1e1e', text: '#eeeeee' });
    const mjml = `## Campaign header
#set($greeting = "Hi")
<mjml>
  <mj-head>
    <mj-title>VIP</mj-title>
    <mj-style>${darkStyle}</mj-style>
  </mj-head>
  <mj-body>
    <mj-section>
      <mj-column>
        <mah-if code="#if($vip == true)">
          <mj-text>VIP member</mj-text>
          <mah-elseif code="#elseif($member == true)">
            <mj-text>Regular member</mj-text>
          </mah-elseif>
          <mah-else>
            <mj-text>Guest</mj-text>
          </mah-else>
        </mah-if>
        <mah-each code="#foreach($item in $items)">
          <mj-text>\${item}</mj-text>
        </mah-each>
      </mj-column>
    </mj-section>
  </mj-body>
</mjml>`;

    const res = importMjmlToMah(mjml);
    expect(formatMah(res.mah)).toBe(res.mah);
    expect(res.mah).toContain('## Campaign header');
    expect(res.mah).toContain('#set($greeting = "Hi")');
    expect(res.mah).toContain('#if($vip == true)');
    expect(res.mah).toContain('#elseif($member == true)');
    expect(res.mah).toContain('#else');
    expect(res.mah).toContain('#foreach($item in $items)');
    expect(res.mah).toContain('#end');
    expect(parseDarkCss(res.mah)).toEqual({
      scheme: 'light dark',
      background: '#111111',
      surface: '#1e1e1e',
      text: '#eeeeee',
    });

    const compiled = compileMahSource(res.mah, { path: 'emails/Vip.mah', host: memHost({}) });
    expect(compiled.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
    const rendered = String(velocity.render(compiled.html, { vip: true, items: ['Alpha', 'Beta'] }));
    expect(rendered).toContain('VIP member');
    expect(rendered).not.toContain('Guest');
    expect(rendered).toContain('Alpha');
    expect(rendered).toContain('Beta');
  });

  test('converts the full Nest DEMO_EMAIL (presets, icon cards, mah-row, Velocity, responsive meta)', () => {
    const { tokensScss, systemScss } = presetsToScss(DEMO_PRESETS, DEMO_BRAND_COLORS);
    const footerRes = importMjmlToMah(DEMO_FOOTER, { presets: DEMO_PRESETS, isComponent: true });
    const emailRes = importMjmlToMah(DEMO_EMAIL, {
      presets: DEMO_PRESETS,
      stylesheetHref: '../styles/system.scss',
      componentMap: { [DEMO_FOOTER_NAME]: `../components/${DEMO_FOOTER_NAME}.mah` },
    });

    expect(footerRes.warnings).toEqual([]);
    expect(emailRes.warnings).toEqual([]);
    expect(formatMah(footerRes.mah)).toBe(footerRes.mah);
    expect(formatMah(emailRes.mah)).toBe(emailRes.mah);
    expect(emailRes.mah).toContain(`<include src="../components/${DEMO_FOOTER_NAME}.mah" />`);
    expect(emailRes.mah).toContain('@media (max-width: 991px)');
    expect(emailRes.mah).toContain('@media (max-width: 767px)');

    const files: Record<string, string> = {
      'styles/tokens.scss': tokensScss,
      'styles/system.scss': systemScss,
      [`components/${DEMO_FOOTER_NAME}.mah`]: footerRes.mah,
      'emails/Retirement.mah': emailRes.mah,
    };
    const compiled = compileMah('emails/Retirement.mah', memHost(files));
    expect(compiled.diagnostics.filter((d) => d.level === 'error')).toEqual([]);

    // Render every Nest scenario cleanly in Velocity!
    const scenarios: Record<string, Record<string, string>> = JSON.parse(DEMO_DATA).$scenarios;
    Object.entries(scenarios).forEach(([, data]) => {
      const html = String(velocity.render(compiled.html, data));
      expect(html).not.toMatch(/^\s*#(if|elseif|else|end)\b/m);
      expect(html).not.toContain('${');
      expect(html).toContain('Are you ready to start taking your money?');
      expect(html).toContain('13 million members');
    });
  });

  test('warns on flattened interactive MJML widgets (navbar, accordion, carousel)', () => {
    const mjml = `<mjml><mj-body><mj-section><mj-column>
      <mj-navbar><mj-navbar-link href="https://a">Home</mj-navbar-link></mj-navbar>
      <mj-accordion><mj-accordion-element><mj-accordion-title>Q</mj-accordion-title><mj-accordion-text>A</mj-accordion-text></mj-accordion-element></mj-accordion>
      <mj-carousel><mj-carousel-image src="https://a/1.png" /></mj-carousel>
    </mj-column></mj-section></mj-body></mjml>`;
    const res = importMjmlToMah(mjml);
    expect(res.warnings).toHaveLength(3);
    expect(compileMahSource(res.mah, { path: 'emails/W.mah', host: memHost({}) }).diagnostics.filter((d) => d.level === 'error')).toEqual([]);
  });
});

describe('workspace project import & .mah operations', () => {
  test('importMjmlProject converts legacy MJML project on open and keeps git history', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    const project = ws.project('legacy-acme');
    await project.setMeta({ name: 'Legacy Acme', createdAt: 1 });
    await project.createDemoEmail('Welcome');
    await project.repo.init('Initial MJML');

    expect(await project.hasLegacyMjml()).toBe(true);
    const res = await project.importMjmlProject();
    expect(res.emails).toBe(1);
    expect(res.components).toBe(1);
    expect(res.renamed['email:Welcome']).toBe('Welcome.mah');
    expect(res.renamed[`component:${DEMO_FOOTER_NAME}`]).toBe(`${DEMO_FOOTER_NAME}.mah`);
    expect(await project.hasLegacyMjml()).toBe(false);

    // Sample data stays linked by base name.
    expect(await project.readData('email', 'Welcome.mah')).toBeTruthy();

    // Converted project compiles cleanly with compileMah!
    const files = await project.mahFiles();
    expect(files['styles/tokens.scss']).toBeTruthy();
    expect(files['styles/system.scss']).toBeTruthy();
    const compiled = compileMah('emails/Welcome.mah', memHost(files));
    expect(compiled.diagnostics.filter((d) => d.level === 'error')).toEqual([]);

    // Git history preserves the original MJML commit plus the import commit.
    const log = await project.repo.log();
    expect(log.some((c) => c.message === 'Import MJML project to .mah')).toBe(true);
    expect(log.some((c) => c.message === 'Initial MJML')).toBe(true);
  });

  test('.mah duplicateEmail, createMahComponent, renameComponent and usages work cleanly', async () => {
    const root = memRoot();
    const ws = createWorkspace(root);
    const project = await ws.createProject('Modern');

    // Duplicate .mah email keeps .mah extension.
    const dup = await project.duplicateEmail('Welcome.mah');
    expect(dup).toBe('Welcome copy.mah');
    expect(await project.readData('email', dup)).toBeTruthy();

    // Create, reference, check usages, and rename a .mah component.
    const comp = await project.createMahComponent('Callout');
    expect(comp).toBe('Callout.mah');
    const email = await project.createMahEmail('Promo', '<body>\n  <include src="../components/Callout.mah" />\n</body>\n');
    expect(await project.usages('Callout.mah')).toEqual([email]);

    const renamed = await project.renameComponent('Callout.mah', 'Banner');
    expect(renamed).toBe('Banner.mah');
    expect(await project.readEmail(email)).toContain('src="../components/Banner.mah"');
    expect(await project.usages('Banner.mah')).toEqual([email]);
  });
});
