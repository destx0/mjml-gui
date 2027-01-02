/**
 * Benchmark corpus for `.mah` compile strategies:
 *  - `retirement`: the real Nest retirement template (`examples/nest-retirement`)
 *  - `big-responsive`: a large custom multi-section template with 4 breakpoints,
 *    dark mode, components, Velocity branches, and heavy per-element overrides
 *  - `override-storm`: worst-case override stress test (many elements sharing
 *    base classes + dozens of inline overrides + overlapping @media rules)
 *  - custom `--file <path.mah>`: any `.mah` template on disk
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  makeDarkModeHeavy,
  makeEcommerce20,
  makeEditorialDigest,
  makeEverythingElements,
  makeHeroVmlZigzag,
  makeL10nLongwords,
  makeNestedHiding,
  makeRetirementOverrides,
  makeRetirementVisual,
  makeRtlArabic,
  makeTransactionalInvoice,
  makeVelocityBranches,
  makeVisualScratch,
  makeWrenVisual,
} from './corpusExtra.mjs';

/** Create an in-memory MahHost from a map of relative paths -> file text. */
export function memHost(files) {
  const norm = new Map(Object.entries(files).map(([k, v]) => [k.replace(/^\/+/, ''), v]));
  return {
    readFile(rel) {
      return norm.get(rel.replace(/^\/+/, ''));
    },
  };
}

/** Create a filesystem MahHost rooted at `rootDir`. */
export function diskHost(rootDir) {
  const root = path.resolve(rootDir);
  return {
    readFile(rel) {
      const full = path.resolve(root, rel.replace(/^\/+/, ''));
      if (full !== root && !full.startsWith(root + path.sep)) return undefined;
      return fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, 'utf8') : undefined;
    },
  };
}

function makeBigResponsive() {
  const tokensCss = `:root {
  --brand: #1b365d;
  --accent: #0b6bcb;
  --mint: #0e7c66;
  --coral: #c84b31;
  --ink: #24303c;
  --muted: #5b6874;
  --bg: #f3f5f8;
  --card: #ffffff;
  --tint: #eaf2fb;
  --warm: #fdf3ec;
  --border: #d7e0ea;
  --font: Arial, Helvetica, sans-serif;
  --mono: 'Courier New', Courier, monospace;
}
`;

  const systemCss = `@import "tokens.css";

.email { background-color: var(--bg); padding: 0 24px; }
.shell { background-color: var(--card); border-radius: 12px; padding: 0; }
.section { padding: 28px 32px; }
.section-tight { padding: 20px 32px; }
.section-tint { background-color: var(--tint); border-radius: 10px; padding: 24px 28px; margin: 0 0 24px; }
.section-warm { background-color: var(--warm); border-radius: 10px; padding: 24px 28px; margin: 0 0 24px; }

.h1 { font-family: var(--font); font-size: 34px; line-height: 42px; font-weight: bold; color: var(--brand); margin: 0 0 16px; }
.h2 { font-family: var(--font); font-size: 24px; line-height: 32px; font-weight: bold; color: var(--brand); margin: 0 0 14px; }
.h3 { font-family: var(--font); font-size: 18px; line-height: 26px; font-weight: bold; color: var(--brand); margin: 0 0 8px; }
.lead { font-family: var(--font); font-size: 18px; line-height: 28px; font-weight: normal; color: var(--ink); margin: 0 0 20px; }
.body { font-family: var(--font); font-size: 16px; line-height: 24px; font-weight: normal; color: var(--ink); margin: 0 0 16px; }
.small { font-family: var(--font); font-size: 13px; line-height: 20px; font-weight: normal; color: var(--muted); margin: 0 0 12px; }
.eyebrow { font-family: var(--font); font-size: 12px; line-height: 16px; font-weight: bold; color: var(--accent); letter-spacing: 1px; text-transform: uppercase; margin: 0 0 8px; }
.metric { font-family: var(--font); font-size: 28px; line-height: 34px; font-weight: bold; color: var(--mint); margin: 0 0 4px; }
.code-tag { font-family: var(--mono); font-size: 14px; line-height: 20px; color: var(--brand); background-color: var(--tint); padding: 4px 8px; border-radius: 4px; }

a { color: var(--accent); font-weight: bold; text-decoration: underline; }

.card { background-color: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 20px; margin: 0 0 16px; }
.card-alt { background-color: var(--tint); border: 1px solid var(--border); border-radius: 8px; padding: 18px 20px; margin: 0 0 16px; }
.pill-box { background-color: var(--brand); border-radius: 10px; padding: 24px; margin: 0 0 20px; }
.pill-box p, .pill-box h2 { color: #ffffff; }

.btn-primary {
  background-color: var(--accent);
  color: #ffffff;
  border: 2px solid var(--accent);
  border-radius: 8px;
  font-family: var(--font);
  font-size: 16px;
  line-height: 24px;
  font-weight: bold;
  text-decoration: none;
  padding: 12px 24px;
  margin: 8px 0 20px;
}
.btn-secondary {
  background-color: #ffffff;
  color: var(--brand);
  border: 2px solid var(--brand);
  border-radius: 8px;
  font-family: var(--font);
  font-size: 15px;
  line-height: 22px;
  font-weight: bold;
  text-decoration: none;
  padding: 10px 20px;
  margin: 4px 0 16px;
}

.bullets { margin: 0 0 20px; padding: 0 0 0 24px; font-family: var(--font); font-size: 16px; line-height: 24px; color: var(--ink); }
.bullets li { margin-bottom: 10px; }
.bullets li:last-child { margin-bottom: 0; }

.divider { border-top: 1px solid var(--border); margin: 20px 0; }
.footer-box { background-color: var(--brand); border-radius: 0 0 12px 12px; padding: 28px 32px; }
.footer-text { font-family: var(--font); font-size: 13px; line-height: 20px; color: #d9e4f2; margin: 0 0 10px; }
.legal-box { padding: 20px 16px; }
.center { text-align: center; }
.m-0 { margin: 0; }
.mb-8 { margin-bottom: 8px; }
.mb-12 { margin-bottom: 12px; }
.mb-24 { margin-bottom: 24px; }

/* Unused rules to test pruning too */
.legacy-banner { background-color: #ffeeaa; padding: 40px; }
.unused-promo { font-size: 44px; color: #ff00ff; }

/* -------- Breakpoint 1: Tablet <= 991px -------- */
@media (max-width: 991px) {
  .email { padding: 0 14px; }
  .section { padding: 24px 22px; }
  .section-tight { padding: 18px 22px; }
  .section-tint { padding: 20px 20px; margin-bottom: 20px; }
  .section-warm { padding: 20px 20px; margin-bottom: 20px; }
  .h1 { font-size: 30px; line-height: 38px; }
  .h2 { font-size: 22px; line-height: 30px; }
  .h3 { font-size: 17px; line-height: 24px; }
  .lead { font-size: 17px; line-height: 26px; margin-bottom: 18px; }
  .body { font-size: 15px; line-height: 23px; margin-bottom: 14px; }
  .metric { font-size: 24px; line-height: 30px; }
  .card { padding: 16px; margin-bottom: 14px; }
  .card-alt { padding: 16px; margin-bottom: 14px; }
  .pill-box { padding: 20px; }
  .btn-primary { font-size: 15px; line-height: 22px; padding: 11px 20px; }
  .btn-secondary { font-size: 14px; line-height: 20px; padding: 9px 18px; }
  .footer-box { padding: 24px 22px; }
  .m-0 { margin: 0; }
  .mb-8 { margin-bottom: 8px; }
  .mb-12 { margin-bottom: 12px; }
}

/* -------- Breakpoint 2: Large phone <= 767px -------- */
@media (max-width: 767px) {
  .email { padding: 0 8px; }
  .section { padding: 20px 16px; }
  .section-tight { padding: 14px 16px; }
  .section-tint { padding: 16px; margin-bottom: 16px; }
  .section-warm { padding: 16px; margin-bottom: 16px; }
  .h1 { font-size: 26px; line-height: 34px; margin-bottom: 12px; }
  .h2 { font-size: 20px; line-height: 28px; margin-bottom: 12px; }
  .h3 { font-size: 16px; line-height: 22px; }
  .lead { font-size: 16px; line-height: 24px; margin-bottom: 14px; }
  .body { font-size: 15px; line-height: 22px; margin-bottom: 12px; }
  .small { font-size: 12px; line-height: 18px; }
  .metric { font-size: 22px; line-height: 28px; }
  .card { padding: 14px; margin-bottom: 12px; }
  .card-alt { padding: 14px; margin-bottom: 12px; }
  .pill-box { padding: 16px; margin-bottom: 16px; }
  .btn-primary { font-size: 15px; line-height: 22px; padding: 10px 16px; }
  .btn-secondary { font-size: 14px; line-height: 20px; padding: 9px 14px; }
  .bullets { padding-left: 20px; font-size: 15px; line-height: 22px; }
  .footer-box { padding: 20px 16px; }
  .m-0 { margin: 0; }
}

/* Duplicate breakpoint block (realistic: e.g. from imported component CSS) */
@media (max-width: 767px) {
  .card-badge { font-size: 11px; line-height: 15px; }
  .faq-q { font-size: 15px; line-height: 22px; }
  .faq-a { font-size: 14px; line-height: 21px; }
  .hero-sub { font-size: 15px; line-height: 22px; }
}

/* -------- Breakpoint 3: Small phone <= 480px -------- */
@media (max-width: 480px) {
  .email { padding: 0 4px; }
  .section { padding: 16px 12px; }
  .section-tight { padding: 12px 12px; }
  .h1 { font-size: 22px; line-height: 28px; }
  .h2 { font-size: 18px; line-height: 24px; }
  .lead { font-size: 15px; line-height: 22px; }
  .body { font-size: 14px; line-height: 21px; }
  .card { padding: 12px; }
  .card-alt { padding: 12px; }
  .btn-primary { font-size: 14px; line-height: 20px; }
  .btn-secondary { font-size: 14px; line-height: 20px; }
  .footer-box { padding: 16px 12px; }
}

/* -------- Dark mode -------- */
@media (prefers-color-scheme: dark) {
  .email { background-color: #12171e; }
  .shell { background-color: #1b222c; }
  .card { background-color: #222b38; border-color: #354254; }
  .card-alt { background-color: #1e2d3f; border-color: #354254; }
  .section-tint { background-color: #1e2d3f; }
  .section-warm { background-color: #2d241e; }
  .h1, .h2, .h3 { color: #e8f0fa; }
  .lead, .body, .bullets { color: #d3dde8; }
  .small { color: #9fb0c4; }
}
`;

  const cardComponent = `<box class="card" style="{{boxStyle}}">
  <p class="eyebrow card-badge" style="{{badgeStyle}}">{{badge}}</p>
  <h3 class="h3" style="{{titleStyle}}">{{title}}</h3>
  <p class="body" style="{{bodyStyle}}">{{copy}}</p>
  <content></content>
</box>
`;

  const faqComponent = `<box class="card-alt" style="{{boxStyle}}">
  <p class="h3 faq-q" style="{{qStyle}}">{{q}}</p>
  <p class="body faq-a m-0" style="{{aStyle}}">{{a}}</p>
</box>
`;

  const cards = [
    { badge: 'PLAN A', title: 'Flexible drawdown', copy: 'Take ad-hoc lump sums whenever your household budget changes, keeping the remainder invested.', boxStyle: 'background-color:#ffffff;padding:22px 20px', badgeStyle: 'color:#0e7c66', titleStyle: 'color:#1b365d', bodyStyle: 'margin-bottom:12px' },
    { badge: 'PLAN B', title: 'Guaranteed income', copy: 'Convert all or part of your balance into a steady annual payment with optional inflation protection.', boxStyle: 'background-color:#f8fbff;padding:22px 20px;border-color:#b8d0ea', badgeStyle: 'color:#0b6bcb', titleStyle: 'font-size:19px', bodyStyle: 'color:#1e293b;margin-bottom:12px' },
    { badge: 'PLAN C', title: 'Tax-free cash first', copy: 'Withdraw up to twenty-five percent tax-free while deciding how to structure later withdrawals.', boxStyle: 'background-color:#fffaf5;padding:22px 20px;border-color:#ecc9a8', badgeStyle: 'color:#c84b31', titleStyle: 'font-size:19px;color:#7c2d12', bodyStyle: 'margin-bottom:14px' },
    { badge: 'PLAN D', title: 'Leave it invested', copy: 'Keep your money growing past your target date if you are still earning or have other savings.', boxStyle: 'background-color:#f4fbf8;padding:20px 24px', badgeStyle: 'color:#0e7c66', titleStyle: '', bodyStyle: 'font-size:15px;margin-bottom:10px' },
    { badge: 'PLAN E', title: 'Combine two options', copy: 'Split your balance between guaranteed income for essentials and flexible access for travel or projects.', boxStyle: 'background-color:#ffffff;padding:20px 24px;border-radius:12px', badgeStyle: 'color:#5b21b6', titleStyle: 'color:#3b0764', bodyStyle: 'line-height:25px;margin-bottom:12px' },
    { badge: 'PLAN F', title: 'Guided transfer review', copy: 'Compare fees, guarantees, and service levels carefully before moving any long-standing savings.', boxStyle: 'background-color:#f9fafb;padding:18px 22px', badgeStyle: 'color:#475569', titleStyle: 'font-size:17px', bodyStyle: 'color:#334155;margin-bottom:8px' },
  ];

  const faqs = [
    { q: 'When do I need to make a decision?', a: 'There is no hard deadline. Your money stays invested until you tell us what you want to do, and you can update your target date online at any time.', boxStyle: '', qStyle: '', aStyle: '' },
    { q: 'How is tax calculated on withdrawals?', a: 'Typically the first quarter is tax-free and the remaining three quarters are taxed at your marginal income tax rate for that tax year.', boxStyle: 'background-color:#f2f7fd', qStyle: 'color:#0b4a8b', aStyle: 'font-size:15px' },
    { q: 'Can I speak to an independent adviser?', a: 'Yes. Free impartial guidance is available for anyone over fifty, and you can also appoint a regulated financial adviser.', boxStyle: 'border-color:#c4d8ee', qStyle: '', aStyle: 'color:#2d3b48' },
    { q: 'What happens if my circumstances change?', a: 'You can pause, reduce, or increase flexible payments online without exit penalties, subject to minimum balance rules.', boxStyle: 'padding:20px 24px', qStyle: 'font-size:17px', aStyle: '' },
    { q: 'Are my beneficiaries automatically updated?', a: 'Beneficiary nominations are separate from your will. Review them once a year so your wishes are always on file.', boxStyle: '', qStyle: 'color:#1b365d', aStyle: 'line-height:23px' },
  ];

  const emailMah = `#set($memberName = "Alex Morgan")
<head>
  <title>Quarterly Account Summary &amp; Responsive Options</title>
  <meta name="preheader" content="Review your annual statement, options, and key dates">
  <link rel="stylesheet" href="../styles/system.css">
  <style>
    /* Template-level overrides (triggers keepOwnLook + extra media compaction) */
    @media (max-width: 991px) {
      h2 { font-size: 21px; line-height: 29px; }
      p { line-height: 23px; }
    }
    @media (max-width: 767px) {
      h2 { font-size: 19px; line-height: 26px; }
      p { line-height: 22px; }
      .custom-pad { padding: 14px 12px; }
      .promo-highlight { font-size: 16px; line-height: 23px; }
    }
    @media (max-width: 480px) {
      .custom-pad { padding: 10px 8px; }
      .promo-highlight { font-size: 15px; line-height: 21px; }
    }
  </style>
</head>
<body class="email" width="680" stack-at="767" trim-end phone-text="16" link-hover="#084298">
  <box class="shell" max-width="680">
    <!-- Top bar -->
    <box class="section-tight" style="border-bottom:1px solid #d7e0ea">
      <row gap="12" valign="middle" no-stack>
        <col width="60%">
          <p class="eyebrow m-0">NORTHSTAR SAVINGS</p>
        </col>
        <col width="40%" align="right">
          <p class="small m-0" style="text-align:right">Ref: <span class="code-tag">NS-88412</span></p>
        </col>
      </row>
    </box>

    <!-- Hero -->
    <box class="section" style="background-color:#eaf2fb;border-bottom:1px solid #d7e0ea">
      <p class="eyebrow" style="color:#0e7c66">ANNUAL PLANNING BRIEF</p>
      <h1 class="h1" style="margin-bottom:12px">Your options for the year ahead, $memberName</h1>
      <p class="lead hero-sub" style="color:#2d3c4a;margin-bottom:20px">Everything you need to compare income paths, check fee impact, and plan withdrawals across desktop, tablet, and phone.</p>
      <row gap="12" stack-on="mobile">
        <col width="50%">
          <btn class="btn-primary" href="https://example.com/plan" width="240" full-on="767">Review your plan</btn>
        </col>
        <col width="50%">
          <btn class="btn-secondary" href="https://example.com/calculator" width="220" full-on="767">Open calculator</btn>
        </col>
      </row>
    </box>

    <!-- KPI strip: 3 columns, stacks on tablet & mobile -->
    <box class="section custom-pad">
      <h2 class="h2">Snapshot at a glance</h2>
      <row gap="14" stack-on="mobile">
        <col width="33%">
          <box class="card center" style="padding:18px 14px;background-color:#f8fbff">
            <p class="metric" style="color:#1b365d">£48,920</p>
            <p class="small m-0">Current pot value</p>
          </box>
        </col>
        <col width="33%">
          <box class="card center" style="padding:18px 14px;background-color:#f4fbf8">
            <p class="metric" style="color:#0e7c66">+6.4%</p>
            <p class="small m-0">12-month growth</p>
          </box>
        </col>
        <col width="34%">
          <box class="card center" style="padding:18px 14px;background-color:#fffaf5">
            <p class="metric" style="color:#c84b31">0.30%</p>
            <p class="small m-0">Annual charge</p>
          </box>
        </col>
      </row>
      <p class="body promo-highlight" style="font-size:17px;color:#1b365d;margin-top:16px">Figures reflect market close on 31 December and include employer contributions received in the final quarter.</p>
    </box>

    <!-- Highlight banner with hide-on desktop / mobile variants -->
    <box class="section-tight">
      <box class="pill-box" hide-on="mobile">
        <h2 class="h2" style="color:#ffffff;font-size:22px;margin-bottom:8px">Desktop planning workspace ready</h2>
        <p class="body m-0" style="color:#e6eef8">Compare side-by-side tax scenarios and download a full PDF breakdown from your dashboard.</p>
      </box>
      <box class="pill-box" hide-on="desktop" style="background-color:#0e7c66">
        <h2 class="h2" style="color:#ffffff;font-size:20px;margin-bottom:6px">Quick mobile check-in</h2>
        <p class="body m-0" style="color:#e6f7f3">Tap below to preview your monthly estimate in under two minutes.</p>
      </box>
    </box>

    <!-- Six option cards in 2-col rows with heavy per-card overrides -->
    <box class="section">
      <h2 class="h2" style="margin-bottom:8px">Six ways to use your savings</h2>
      <p class="body" style="color:#475569;margin-bottom:20px">Each option below has tailored spacing, color, and typography overrides so we benchmark how the compiler handles dense custom styling.</p>
      <row gap="16" stack-on="mobile">
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[0].badge}" title="${cards[0].title}" copy="${cards[0].copy}" boxStyle="${cards[0].boxStyle}" badgeStyle="${cards[0].badgeStyle}" titleStyle="${cards[0].titleStyle}" bodyStyle="${cards[0].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-a">Read drawdown guide</a></p>
          </include>
        </col>
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[1].badge}" title="${cards[1].title}" copy="${cards[1].copy}" boxStyle="${cards[1].boxStyle}" badgeStyle="${cards[1].badgeStyle}" titleStyle="${cards[1].titleStyle}" bodyStyle="${cards[1].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-b">Explore annuity rates</a></p>
          </include>
        </col>
      </row>
      <row gap="16" stack-on="mobile">
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[2].badge}" title="${cards[2].title}" copy="${cards[2].copy}" boxStyle="${cards[2].boxStyle}" badgeStyle="${cards[2].badgeStyle}" titleStyle="${cards[2].titleStyle}" bodyStyle="${cards[2].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-c">Estimate tax-free lump sum</a></p>
          </include>
        </col>
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[3].badge}" title="${cards[3].title}" copy="${cards[3].copy}" boxStyle="${cards[3].boxStyle}" badgeStyle="${cards[3].badgeStyle}" titleStyle="${cards[3].titleStyle}" bodyStyle="${cards[3].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-d">View fund performance</a></p>
          </include>
        </col>
      </row>
      <row gap="16" stack-on="mobile">
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[4].badge}" title="${cards[4].title}" copy="${cards[4].copy}" boxStyle="${cards[4].boxStyle}" badgeStyle="${cards[4].badgeStyle}" titleStyle="${cards[4].titleStyle}" bodyStyle="${cards[4].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-e">Build blended plan</a></p>
          </include>
        </col>
        <col width="50%">
          <include src="../components/OptionCard.mah" badge="${cards[5].badge}" title="${cards[5].title}" copy="${cards[5].copy}" boxStyle="${cards[5].boxStyle}" badgeStyle="${cards[5].badgeStyle}" titleStyle="${cards[5].titleStyle}" bodyStyle="${cards[5].bodyStyle}">
            <p class="small m-0"><a href="https://example.com/opt-f">Check transfer checklist</a></p>
          </include>
        </col>
      </row>
    </box>

    <!-- Checklist + tinted callout -->
    <box class="section-tight">
      <box class="section-tint">
        <h2 class="h2" style="color:#0b4a8b">Before you confirm your choice</h2>
        <p class="body">Take ten minutes to walk through these four checks so there are no surprises when your first payment is scheduled:</p>
        <ul class="bullets">
          <li>Confirm your bank details and current postal address in your online profile.</li>
          <li style="color:#1b365d">Check whether taking taxable cash this year moves you into a higher tax band.</li>
          <li>Review your state pension forecast alongside your private workplace savings.</li>
          <li style="font-weight:bold;color:#0e7c66">Keep a copy of your written quote before cancelling any existing guarantee.</li>
        </ul>
        <btn class="btn-primary" href="https://example.com/checklist" width="260" style="background-color:#0e7c66;border-color:#0e7c66">Start pre-retirement check</btn>
      </box>
    </box>

    <!-- Warm editorial note with Velocity branch -->
    <box class="section-tight">
      <box class="section-warm">
        <h2 class="h2" style="color:#7c2d12;font-size:22px">Important guidance notice</h2>
        #if($hasBonus)
        <p class="body" style="color:#5c2810">Your account includes a loyalty fee rebate applied automatically on 1 April.</p>
        #else
        <p class="body" style="color:#5c2810">Free impartial appointments are available by phone or online to talk through your choices in plain English.</p>
        #end
        <hr class="divider">
        <p class="small m-0" style="color:#7c2d12">Appointments take about 45 minutes and do not involve any sales recommendations. <a href="https://example.com/guidance">Book an appointment</a>.</p>
      </box>
    </box>

    <!-- FAQ accordion-style stack -->
    <box class="section">
      <h2 class="h2">Frequently asked questions</h2>
      ${faqs.map((f) => `<include src="../components/FaqItem.mah" q="${f.q}" a="${f.a}" boxStyle="${f.boxStyle}" qStyle="${f.qStyle}" aStyle="${f.aStyle}"></include>`).join('\n      ')}
    </box>

    <!-- Footer -->
    <box class="footer-box">
      <row gap="16" stack-on="mobile">
        <col width="60%">
          <p class="footer-text" style="font-weight:bold;color:#ffffff">Northstar Savings Ltd</p>
          <p class="footer-text">Registered office: 10 Harbour Way, Bristol BS1 4TR. Regulated for workplace savings administration.</p>
        </col>
        <col width="40%">
          <p class="footer-text"><a href="https://example.com/help" style="color:#ffffff">Help centre</a></p>
          <p class="footer-text"><a href="https://example.com/privacy" style="color:#ffffff">Privacy notice</a></p>
          <p class="footer-text m-0"><a href="https://example.com/prefs" style="color:#ffffff">Email preferences</a></p>
        </col>
      </row>
    </box>
  </box>

  <box class="legal-box center" max-width="680">
    <p class="small m-0">This summary is for information only and is not personal financial advice.</p>
  </box>
</body>
`;

  return {
    id: 'big-responsive',
    label: 'Big responsive (4 breakpoints + dark + overrides)',
    entry: 'emails/BigResponsive.mah',
    host: memHost({
      'styles/tokens.css': tokensCss,
      'styles/system.css': systemCss,
      'components/OptionCard.mah': cardComponent,
      'components/FaqItem.mah': faqComponent,
      'emails/BigResponsive.mah': emailMah,
    }),
    data: { hasBonus: false },
  };
}

function makeOverrideStorm() {
  const css = `
.wrap { background-color: #f4f6f8; padding: 16px; }
.sheet { background-color: #ffffff; padding: 24px; border-radius: 8px; }
.t-head { font-family: Arial, Helvetica, sans-serif; font-size: 26px; line-height: 34px; font-weight: bold; color: #162a42; margin: 0 0 12px; }
.t-sub { font-family: Arial, Helvetica, sans-serif; font-size: 18px; line-height: 26px; font-weight: bold; color: #243b53; margin: 0 0 8px; }
.t-copy { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; font-weight: normal; color: #334e68; margin: 0 0 14px; }
.t-note { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 19px; font-weight: normal; color: #627d98; margin: 0 0 10px; }
.tile { background-color: #f8fafc; border: 1px solid #d9e2ec; border-radius: 6px; padding: 16px; margin: 0 0 14px; }
.cta { background-color: #0b6bcb; color: #ffffff; border-radius: 6px; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; font-weight: bold; text-decoration: none; padding: 10px 18px; margin: 0 0 12px; }

@media (max-width: 991px) {
  .wrap { padding: 12px; }
  .sheet { padding: 20px; }
  .t-head { font-size: 24px; line-height: 32px; }
  .t-sub { font-size: 17px; line-height: 24px; }
  .t-copy { font-size: 15px; line-height: 22px; }
  .tile { padding: 14px; margin-bottom: 12px; }
}
@media (max-width: 767px) {
  .wrap { padding: 8px; }
  .sheet { padding: 16px; }
  .t-head { font-size: 22px; line-height: 28px; }
  .t-sub { font-size: 16px; line-height: 22px; }
  .t-copy { font-size: 14px; line-height: 21px; }
  .tile { padding: 12px; margin-bottom: 10px; }
}
@media (max-width: 480px) {
  .wrap { padding: 4px; }
  .sheet { padding: 12px; }
  .t-head { font-size: 20px; line-height: 26px; }
  .t-copy { font-size: 14px; line-height: 20px; }
  .tile { padding: 10px; margin-bottom: 8px; }
}
@media (prefers-color-scheme: dark) {
  .wrap { background-color: #10161d; }
  .sheet { background-color: #1a232e; }
  .tile { background-color: #222e3c; border-color: #36475a; }
  .t-head, .t-sub { color: #ebf2f7; }
  .t-copy { color: #cdd9e5; }
  .t-note { color: #9ab0c5; }
}
`;

  const palette = ['#162a42', '#0e7c66', '#9b2c2c', '#6b46c1', '#b45309'];
  const bgs = ['#f8fafc', '#f0f7ff', '#f3fbf7', '#fff8f1', '#faf5ff'];
  const blocks = [];
  for (let i = 0; i < 24; i++) {
    const c = palette[i % palette.length];
    const bg = bgs[i % bgs.length];
    const extraPad = 14 + (i % 4) * 2;
    const extraFs = 14 + (i % 3);
    const cls = `ov-${i}`;
    blocks.push(`<box class="tile ${cls}" style="background-color:${bg};padding:${extraPad}px 18px;margin-bottom:${10 + (i % 3) * 4}px">
      <h2 class="t-sub" style="color:${c};font-size:${16 + (i % 4)}px">Section block ${i + 1}: custom overrides</h2>
      <p class="t-copy" style="font-size:${extraFs}px;line-height:${extraFs + 8}px;margin-bottom:${8 + (i % 3) * 4}px">Item ${i + 1} mixes a shared typography class with element-level overrides and per-breakpoint responsive rules.</p>
      <p class="t-note" style="color:${i % 2 === 0 ? '#486581' : '#627d98'}">Footnote ${i + 1} with <a href="https://example.com/item/${i + 1}">reference link</a>.</p>
    </box>`);
  }

  // Add per-block @media overrides (many sharing identical declarations, some redundant!)
  const extraMedia = `
@media (max-width: 991px) {
  ${Array.from({ length: 24 }, (_, i) => `.ov-${i} { padding: ${12 + (i % 2) * 2}px 14px; margin-bottom: ${10 + (i % 2) * 2}px; }`).join('\n  ')}
}
@media (max-width: 767px) {
  ${Array.from({ length: 24 }, (_, i) => `.ov-${i} { padding: ${10 + (i % 2) * 2}px 12px; margin-bottom: ${8 + (i % 2) * 2}px; }`).join('\n  ')}
}
@media (max-width: 480px) {
  ${Array.from({ length: 24 }, (_, i) => `.ov-${i} { padding: 10px; margin-bottom: 8px; }`).join('\n  ')}
}
`;

  const mah = `<head>
  <title>Override Storm Stress Test</title>
  <link rel="stylesheet" href="../styles/storm.css">
  <style>
    @media (max-width: 767px) {
      h2 { font-size: 16px; line-height: 22px; }
      p { line-height: 21px; }
    }
    ${extraMedia}
  </style>
</head>
<body class="wrap" width="640" stack-at="767" trim-end>
  <box class="sheet" max-width="640">
    <h1 class="t-head" style="margin-bottom:16px">Override Storm: 24 customized blocks × 4 breakpoints</h1>
    <p class="t-copy" style="font-size:16px;margin-bottom:20px">Stress-tests inline style repetition, keepOwnLook rules, box media margins, duplicate @media blocks, and important-flag overhead.</p>
    ${blocks.join('\n    ')}
    <btn class="cta" href="https://example.com/all" width="220" full-on="767">View full report</btn>
  </box>
</body>
`;

  return {
    id: 'override-storm',
    label: 'Override storm (24 custom blocks × 4 breakpoints)',
    entry: 'emails/OverrideStorm.mah',
    host: memHost({
      'styles/storm.css': css,
      'emails/OverrideStorm.mah': mah,
    }),
    data: null,
  };
}

export function loadCorpus(repoRoot, customFile) {
  if (customFile) {
    const abs = path.resolve(customFile);
    const dir = path.dirname(abs);
    const root = path.basename(dir) === 'emails' || path.basename(dir) === 'components' ? path.dirname(dir) : dir;
    const rel = path.relative(root, abs).split(path.sep).join('/');
    return [
      {
        id: path.basename(abs, path.extname(abs)),
        label: `Custom (${rel})`,
        entry: rel,
        host: diskHost(root),
        data: null,
      },
    ];
  }

  const retirementRoot = path.join(repoRoot, 'examples/nest-retirement');
  const wrenRoot = path.join(repoRoot, 'examples/little-wren');
  const wrenData = JSON.parse(fs.readFileSync(path.join(wrenRoot, 'data.json'), 'utf8')).$scenarios.Asha;

  return [
    {
      id: 'retirement-clean',
      label: 'Nest Retirement (original Velocity sample)',
      entry: 'emails/Retirement.mah',
      host: diskHost(retirementRoot),
      scenarioName: 'Registered + Standard',
    },
    makeRetirementVisual(),
    makeRetirementOverrides(repoRoot),
    {
      id: 'wren-clean',
      label: 'Little Wren Coffee (original sample)',
      entry: 'emails/Welcome.mah',
      host: diskHost(wrenRoot),
      data: wrenData,
    },
    makeWrenVisual(),
    makeEverythingElements(),
    makeVisualScratch(),
    makeEcommerce20(),
    makeEditorialDigest(),
    makeTransactionalInvoice(),
    makeVelocityBranches(),
    makeDarkModeHeavy(),
    makeRtlArabic(),
    makeL10nLongwords(),
    makeHeroVmlZigzag(),
    makeNestedHiding(),
    makeBigResponsive(),
    makeOverrideStorm(),
  ];
}
