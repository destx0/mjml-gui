/**
 * Extended synthetic & visually-rebuilt `.mah` benchmark templates:
 *  - `retirement-visual`: Nest Retirement recreated visually in `.mah` with
 *    different brand values + visual-editor inline styles & `box-N`/`p-N`/`h2-N`
 *    overrides across `min-width: 992px`, `max-width: 991px`, `max-width: 767px`
 *  - `retirement-overrides`: Real Nest Retirement `system.css` + heavy visual
 *    editor `<head><style>` overrides (desktop/tablet/mobile) + inline tweaks
 *  - `wren-visual`: Little Wren recreated visually with different brand values
 *    (6 products, visual-editor inline styles + 3-tier media rules + dark mode)
 *  - `everything-elements`: Every `.mah` element, row mode, grid, list, VML bg
 *  - `visual-scratch`: 10-section landing email built 100% visually from scratch
 *  - `ecommerce-20`: 20-product catalog (Gmail 102 KB clipping stress test)
 *  - `editorial-digest`: Long-form 10-article newsletter (`phone-text`, `trim-end`)
 *  - `transactional-invoice`: Dense multi-table receipt & statement
 *  - `velocity-branches`: Multi-branch `#if/#elseif/#else` + `#foreach` template
 *  - `dark-mode-heavy`: Dual-theme email with 35+ dark mode + `[data-ogsc]` rules
 */
import fs from 'node:fs';
import path from 'node:path';

const memHost = (files) => {
  const norm = new Map(Object.entries(files).map(([k, v]) => [k.replace(/^\/+/, ''), v]));
  return { readFile: (rel) => norm.get(rel.replace(/^\/+/, '')) };
};

/** 1. Nest Retirement recreated visually in `.mah` with different brand values & visual-editor overrides. */
export function makeRetirementVisual() {
  const F = "Georgia, 'Times New Roman', serif";
  const S = 'Verdana, Geneva, sans-serif';
  const P_BASE = `font-family:${S};font-size:16px;line-height:26px;font-weight:normal;color:#24323a;margin:0 0 22px`;
  const H2_BASE = `font-family:${F};font-size:25px;line-height:33px;font-weight:bold;color:#143642;margin:0 0 18px;padding-top:10px`;
  const CARD_BASE = `background-color:#f6f8fa;border:1px solid #d9e3ea;border-radius:10px;padding:18px 20px;margin:0 0 20px`;

  const statRows = [
    ['cid:potValue', 'Current savings balance:', '£64,850* as of 1 January 2027'],
    ['cid:flexibleIncome', 'Estimated 25% tax-free lump sum:', '£16,212.50**'],
    ['cid:calendar', 'Selected target retirement date:', '15 March 2027'],
    ['cid:FundInvested', 'Primary investment fund:', 'Harbour Balanced Growth 2027'],
  ];

  const optionCards = [
    ['Take a flexible monthly income', 'Draw regular monthly amounts while keeping the rest of your pot invested for future growth.', '#ffffff', '#143642'],
    ['Take tax-free cash plus drawdown', 'Withdraw up to twenty-five percent tax-free now and leave the remainder flexible for later years.', '#f4faf8', '#0f5c52'],
    ['Buy a guaranteed income for life', 'Convert part or all of your savings into an annuity that pays a predictable amount every month.', '#fff9f2', '#8a4300'],
    ['Withdraw the full balance in one go', 'Take everything as a single lump sum—remember seventy-five percent is added to your taxable income.', '#faf5ff', '#4c1d95'],
  ];

  const iconBenefits = [
    'Compare monthly income estimates side by side in minutes',
    'Combine older workplace pots into one clear annual statement',
    'Update your target date or investment mix with no exit charge',
    'Nominate who should inherit your remaining pot',
  ];

  const mah = `<head>
  <title>Harbour Retirement — Your 6-week planning summary</title>
  <meta name="preheader" content="Your savings snapshot and retirement choices for March 2027">
  <style>
    @media screen and (min-width: 992px) {
      .box-1 { padding: 36px 28px; }
      .h1-1 { font-size: 36px; line-height: 44px; }
      .box-2 { padding: 28px 24px; }
      .btn-1 { padding: 14px 28px; }
    }
    @media (max-width: 991px) {
      .email-wrap { padding: 0 12px; }
      .box-1 { padding: 28px 20px; }
      .h1-1 { font-size: 28px; line-height: 36px; }
      .box-2 { padding: 22px 16px; }
      .h2-1 { font-size: 22px; line-height: 30px; }
      .h2-2 { font-size: 22px; line-height: 30px; }
      .h2-3 { font-size: 22px; line-height: 30px; }
      .h2-4 { font-size: 22px; line-height: 30px; }
      .h2-5 { font-size: 22px; line-height: 30px; }
      .p-1 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-2 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-3 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-4 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-5 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-6 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-7 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .p-8 { font-size: 15px; line-height: 24px; margin-bottom: 18px; }
      .card-1 { padding: 16px; margin-bottom: 16px; }
      .card-2 { padding: 16px; margin-bottom: 16px; }
      .card-3 { padding: 16px; margin-bottom: 16px; }
      .card-4 { padding: 16px; margin-bottom: 16px; }
      .btn-1 { font-size: 15px; line-height: 22px; }
      .btn-2 { font-size: 15px; line-height: 22px; }
    }
    @media (max-width: 767px) {
      .email-wrap { padding: 0 6px; }
      .box-1 { padding: 22px 14px; }
      .h1-1 { font-size: 24px; line-height: 32px; }
      .box-2 { padding: 16px 12px; }
      .h2-1 { font-size: 20px; line-height: 28px; padding-top: 0; }
      .h2-2 { font-size: 20px; line-height: 28px; padding-top: 0; }
      .h2-3 { font-size: 20px; line-height: 28px; padding-top: 0; }
      .h2-4 { font-size: 20px; line-height: 28px; padding-top: 0; }
      .h2-5 { font-size: 20px; line-height: 28px; padding-top: 0; }
      .p-1 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-2 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-3 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-4 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-5 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-6 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-7 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .p-8 { font-size: 14px; line-height: 22px; margin-bottom: 14px; }
      .card-1 { padding: 14px 12px; margin-bottom: 12px; }
      .card-2 { padding: 14px 12px; margin-bottom: 12px; }
      .card-3 { padding: 14px 12px; margin-bottom: 12px; }
      .card-4 { padding: 14px 12px; margin-bottom: 12px; }
      .foot-1 { padding: 24px 12px; }
    }
  </style>
</head>
<body class="email-wrap" width="760" stack-at="767px" style="background-color:#eef3f6;padding:0 24px">
  <box style="padding:32px 16px 24px;text-align:center">
    <img src="cid:logo" width="110" height="110" alt="Harbour Retirement">
  </box>

  <box class="box-1" max-width="1040" style="background-color:#143642;border-radius:12px;padding:32px 24px;text-align:center">
    <h1 class="h1-1" style="font-family:${F};font-size:32px;line-height:40px;font-weight:bold;color:#ffffff;margin:0 0 16px">Are you ready to start taking your retirement savings?</h1>
    <p style="font-family:${S};font-size:17px;line-height:26px;color:#d6e6ec;margin:0 0 22px">Six weeks to go—here is your personalised overview and every option available to you.</p>
    <img src="cid:Banner" width="220" height="190" alt="" style="margin:0 auto">
  </box>

  <box class="box-2" style="background-color:#ffffff;border-radius:12px;padding:28px 24px;margin:24px 0">
    <h2 class="h2-1" style="${H2_BASE};padding-top:0">Your savings details</h2>
    ${statRows
      .map(
        ([icon, label, val]) => `<row gap="14px" valign="middle" no-stack style="margin:0 0 12px">
      <col width="48px"><img src="${icon}" width="44" height="44" alt=""></col>
      <col>
        <p style="font-family:${S};font-size:14px;line-height:20px;color:#5b6f7b;margin:0">${label}</p>
        <p style="font-family:${S};font-size:17px;line-height:24px;font-weight:bold;color:#143642;margin:0">${val}</p>
      </col>
    </row>`,
      )
      .join('\n    ')}
  </box>

  <box style="background-color:#ffffff;border-radius:12px;padding:28px 24px;margin:0 0 24px">
    <h2 class="h2-2" style="${H2_BASE};padding-top:0">Hello Jordan,</h2>
    <p class="p-1" style="${P_BASE}">You have six weeks left until your selected retirement date. You don’t have to take any action if you’d prefer to stay invested, but now is a great moment to review your options.</p>
    <p class="p-2" style="${P_BASE}">You can keep topping up your savings through work or personal contributions, or switch to a lower-volatility fund if you plan to withdraw soon.</p>
    <ul style="font-family:${S};font-size:16px;line-height:26px;color:#24323a;margin:0 0 22px;padding:0 0 0 28px">
      <li style="margin-bottom:10px">Decide whether you want lump sums, steady income, or a mix of both</li>
      <li style="margin-bottom:10px">Check how withdrawals affect your income tax band for the year</li>
      <li>Tell us where your money should go before 15 March 2027</li>
    </ul>

    <h2 class="h2-3" style="${H2_BASE}">Why set up your online dashboard?</h2>
    <box style="background-color:#e6f2f5;border-radius:10px;padding:22px 18px;margin:0 0 24px">
      ${iconBenefits
        .map(
          (txt, i) => `<box style="background-color:#ffffff;border-radius:8px;padding:14px 16px;margin:0 0 ${i === iconBenefits.length - 1 ? 16 : 12}px">
        <row gap="12px" valign="middle" no-stack>
          <col width="36px"><img src="cid:Calculator" width="32" height="32" alt=""></col>
          <col><p style="font-family:${S};font-size:15px;line-height:23px;color:#143642;margin:0">${txt}</p></col>
        </row>
      </box>`,
        )
        .join('\n      ')}
      <btn class="btn-1" href="https://example.com/setup" width="260" align="center" full-at="767px" style="background-color:#ec9a29;color:#143642;border:2px solid #ec9a29;border-radius:8px;font-family:${S};font-size:16px;line-height:24px;font-weight:bold;text-decoration:none;padding:12px 20px;margin:4px 0 0">Set up your account</btn>
    </box>

    <h2 class="h2-4" style="${H2_BASE}">A quick look at your four options</h2>
    <p class="p-3" style="${P_BASE}">Each card below mirrors a visually tweaked block with custom colors, borders, and per-breakpoint spacing overrides.</p>
    ${optionCards
      .map(
        ([title, copy, bg, col], idx) => `<box class="card-${idx + 1}" style="${CARD_BASE};background-color:${bg}">
      <h3 style="font-family:${F};font-size:19px;line-height:26px;font-weight:bold;color:${col};margin:0 0 8px">${title}</h3>
      <p class="p-${idx + 4}" style="${P_BASE};margin-bottom:0">${copy}</p>
    </box>`,
      )
      .join('\n    ')}

    <btn class="btn-2" href="https://example.com/compare" width="250" align="center" full-at="767px" style="background-color:#ffffff;color:#143642;border:2px solid #143642;border-radius:8px;font-family:${S};font-size:16px;line-height:24px;font-weight:bold;text-decoration:none;padding:11px 18px;margin:8px 0 24px">Compare all options</btn>

    <h2 class="h2-5" style="${H2_BASE}">Need free impartial guidance?</h2>
    <box style="background-color:#fdf6ec;border:1px solid #f0d7b5;border-radius:10px;padding:20px 22px;margin:0 0 20px">
      <p class="p-8" style="${P_BASE};margin-bottom:14px">Book a free 45-minute appointment with an independent specialist to walk through tax allowances, guaranteed income quotes, and drawdown rules.</p>
      <p style="font-family:${S};font-size:15px;line-height:23px;color:#143642;margin:0"><a href="https://example.com/guidance" style="color:#a8201a;font-weight:bold;text-decoration:underline">Book your free session online</a></p>
    </box>
    <hr style="border:0;border-top:1px solid #d9e3ea;margin:20px 0">
    <p style="font-family:${S};font-size:13px;line-height:20px;color:#5b6f7b;margin:0 0 8px">*Valuation shown is illustrative and fluctuates daily with market prices.</p>
    <p style="font-family:${S};font-size:13px;line-height:20px;color:#5b6f7b;margin:0">**Tax treatment depends on your individual circumstances and may change.</p>
  </box>

  <box class="foot-1" max-width="1040" style="background-color:#143642;border-radius:12px 12px 0 0;padding:32px 24px;text-align:center">
    <p style="font-family:${S};font-size:14px;line-height:22px;color:#d6e6ec;margin:0 0 12px">Harbour Retirement Services · 40 Quay Street, Bristol BS1 2AA</p>
    <p style="font-family:${S};font-size:13px;line-height:20px;color:#b2ccd6;margin:0"><a href="https://example.com/help" style="color:#ffffff">Help centre</a> · <a href="https://example.com/privacy" style="color:#ffffff">Privacy</a> · <a href="https://example.com/unsub" style="color:#ffffff">Unsubscribe</a></p>
  </box>
</body>
`;

  return {
    id: 'retirement-visual',
    label: 'Nest Retirement REBUILT visually (inline + 3-tier editor classes)',
    entry: 'emails/RetirementVisual.mah',
    host: memHost({ 'emails/RetirementVisual.mah': mah }),
    data: null,
  };
}

/** 2. Real Nest Retirement + heavy visual-editor `<head><style>` overrides & per-element inline tweaks. */
export function makeRetirementOverrides(repoRoot) {
  const baseDir = path.join(repoRoot, 'examples/nest-retirement');
  const origMah = fs.readFileSync(path.join(baseDir, 'emails/Retirement.mah'), 'utf8');
  const extraHeadStyle = `  <style>
    /* Visual-editor overrides added on top of system.css across 3 tiers */
    @media screen and (min-width: 992px) {
      h2 { font-size: 26px; line-height: 34px; }
      p { line-height: 29px; }
      .why-box { padding: 36px 24px; }
      .help-box { padding: 28px 32px 12px 24px; }
    }
    @media (max-width: 991px) {
      h2 { font-size: 21px; line-height: 29px; }
      p { font-size: 16px; line-height: 25px; }
      .why-box { padding: 24px 16px; margin-bottom: 20px; }
      .icon-card { padding: 14px; margin-bottom: 16px; }
      .feature-card { margin-bottom: 18px; }
      .help-box { padding: 20px 18px 8px 18px; }
    }
    @media (max-width: 767px) {
      h2 { font-size: 19px; line-height: 26px; }
      p { font-size: 15px; line-height: 23px; }
      .why-box { padding: 18px 12px; margin-bottom: 16px; }
      .icon-card { padding: 12px; margin-bottom: 12px; }
      .feature-card { margin-bottom: 14px; }
      .help-box { padding: 16px 14px 4px 14px; }
      .footer { padding: 28px 12px; }
    }
    @media (prefers-color-scheme: dark) {
      .email { background-color: #121820; }
      .why-box { background-color: #1c2c3d; }
      .icon-card { background-color: #243447; }
      .feature-card { background-color: #1d2834; }
      .help-box { background-color: #1d2834; }
      .fs-24, .fs-32 { color: #e8f1fa; }
      .fs-18 { color: #cfdce8; }
    }
  </style>
</head>`;
  let tweaked = origMah.replace('</head>', extraHeadStyle);
  // Layer per-element inline overrides on headings & paragraphs to exercise `keepOwnLook` (`mah-ownN`)
  let hCount = 0;
  tweaked = tweaked.replace(/<h2 class="fs-24">/g, () => {
    hCount++;
    const colors = ['#1b365d', '#0e5a5c', '#28465f', '#1d4d72'];
    return `<h2 class="fs-24" style="color:${colors[hCount % colors.length]};margin-bottom:${18 + (hCount % 3) * 4}px">`;
  });
  let pCount = 0;
  tweaked = tweaked.replace(/<p class="fs-18">/g, () => {
    pCount++;
    if (pCount % 3 === 0) return `<p class="fs-18" style="color:#22303c;margin-bottom:${20 + (pCount % 4) * 2}px">`;
    return `<p class="fs-18">`;
  });

  return {
    id: 'retirement-overrides',
    label: 'Nest Retirement + heavy visual-editor overrides + dark mode',
    entry: 'emails/RetirementOverrides.mah',
    host: {
      readFile(rel) {
        const clean = rel.replace(/^\/+/, '');
        if (clean === 'emails/RetirementOverrides.mah') return tweaked;
        const full = path.resolve(baseDir, clean);
        return fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, 'utf8') : undefined;
      },
    },
    scenarioName: 'Registered + Standard',
  };
}

/** 3. Little Wren recreated visually in `.mah` with different brand values (6 products, visual inline + 3-tier media + dark). */
export function makeWrenVisual() {
  const SERIF = "Georgia, 'Times New Roman', serif";
  const SANS = 'Arial, Helvetica, sans-serif';
  const items = [
    ['cid:morning', 'Golden Yunnan Oolong', 'Honeyed stone fruit, loose leaf 150 g', '£14.50', '#ffffff'],
    ['cid:evening', 'Kyoto Roasted Hojicha', 'Warm toasted hazelnut, low caffeine 100 g', '£12.00', '#fcfaf6'],
    ['cid:morning', 'Darjeeling First Flush', 'Crisp muscatel & spring blossom 125 g', '£16.00', '#ffffff'],
    ['cid:evening', 'Ceylon Spiced Chai', 'Cardamom, ginger, cinnamon bark 200 g', '£11.50', '#fcfaf6'],
    ['cid:morning', 'Jasmine Silver Needle', 'Delicate floral buds, hand-rolled 75 g', '£19.00', '#ffffff'],
    ['cid:evening', 'Stoneware Tasting Cup', 'Hand-thrown speckled glaze, 180 ml', '£22.00', '#fcfaf6'],
  ];

  const mah = `<head>
  <title>Saffron &amp; Clay — Your tea parcel is packed</title>
  <meta name="preheader" content="Six freshly packed tins leaving our tea room today">
  <style>
    @media screen and (min-width: 992px) {
      .hero-b { padding: 20px 44px 42px; }
      .h1-v { font-size: 36px; line-height: 44px; }
    }
    @media (max-width: 991px) {
      .wrap-v { padding: 0 14px; }
      .hero-b { padding: 14px 28px 32px; }
      .h1-v { font-size: 30px; line-height: 38px; }
      .card-v { padding: 26px 28px 20px; }
      .item-p1, .item-p2, .item-p3, .item-p4, .item-p5, .item-p6 { padding: 14px 0; }
    }
    @media (max-width: 600px) {
      .wrap-v { padding: 0 8px; }
      .hero-b { padding: 8px 18px 24px; }
      .h1-v { font-size: 26px; line-height: 34px; }
      .card-v { padding: 20px 16px; }
      .brew-v { padding: 20px 16px; }
      .item-p1 { padding: 12px 0; }
      .item-p2 { padding: 12px 0; }
      .item-p3 { padding: 12px 0; }
      .item-p4 { padding: 12px 0; }
      .item-p5 { padding: 12px 0; }
      .item-p6 { padding: 12px 0; }
      .price-1 { font-size: 15px; }
      .price-2 { font-size: 15px; }
      .price-3 { font-size: 15px; }
      .price-4 { font-size: 15px; }
      .price-5 { font-size: 15px; }
      .price-6 { font-size: 15px; }
    }
    @media (prefers-color-scheme: dark) {
      .wrap-v { background-color: #161412; }
      .card-v { background-color: #211e1b; }
      .brew-v { background-color: #2a241d; }
      .item-name { color: #f6efe6; }
      .item-note { color: #bfb4a7; }
    }
  </style>
</head>
<body class="wrap-v" width="620" stack-at="600px" style="background-color:#f6f1e9;padding:0">
  <box style="padding:24px 32px;text-align:center">
    <row width="auto" align="center" gap="12px" valign="middle" no-stack>
      <col><img src="cid:wren" width="42" height="42" alt=""></col>
      <col><p style="font-family:${SERIF};font-size:21px;line-height:26px;color:#5c2c16;margin:0">Saffron &amp; Clay Tea</p></col>
    </row>
  </box>

  <box style="background-color:#5c2c16;border-radius:16px 16px 0 0;text-align:center">
    <img src="cid:hero" width="620" height="260" alt="Tea tins and stoneware pot">
    <box class="hero-b" style="padding:12px 36px 36px">
      <h1 class="h1-v" style="font-family:${SERIF};font-size:34px;line-height:42px;font-weight:normal;color:#ffffff;margin:0 0 12px">Your autumn tea parcel is packed</h1>
      <p style="font-family:${SANS};font-size:16px;line-height:24px;color:#f3dfd1;margin:0 0 24px">Sealed this morning in Bath and scheduled to arrive by Thursday.</p>
      <btn href="https://example.com/parcel" width="210" align="center" full-at="600px" style="background-color:#e5a93c;color:#3d1b0c;border-radius:24px;font-family:${SANS};font-size:16px;line-height:24px;font-weight:bold;text-decoration:none;padding:12px 26px">Track your parcel</btn>
    </box>
  </box>

  <box class="card-v" style="background-color:#ffffff;padding:32px 36px 24px">
    <h2 style="font-family:${SERIF};font-size:22px;line-height:30px;font-weight:normal;color:#5c2c16;margin:0 0 8px">Thank you, Priya</h2>
    <p style="font-family:${SANS};font-size:16px;line-height:24px;color:#3b3530;margin:0 0 20px">Store your loose leaves in a cool cupboard away from sunlight. Here is everything inside box #SC-4490:</p>
    ${items
      .map(
        ([img, name, note, price, bg], i) => `<box class="item-p${i + 1}" style="background-color:${bg};border-top:1px solid #eadfd2;padding:16px 6px">
      <row gap="14px" valign="middle" no-stack>
        <col width="68px"><img src="${img}" width="68" height="68" alt=""></col>
        <col>
          <p class="item-name" style="font-family:${SANS};font-size:16px;line-height:22px;font-weight:bold;color:#5c2c16;margin:0 0 2px">${name}</p>
          <p class="item-note" style="font-family:${SANS};font-size:14px;line-height:20px;color:#6e6258;margin:0">${note}</p>
        </col>
        <col width="70px">
          <p class="price-${i + 1}" style="font-family:${SANS};font-size:16px;line-height:22px;font-weight:bold;color:#5c2c16;text-align:right;margin:0">${price}</p>
        </col>
      </row>
    </box>`,
      )
      .join('\n    ')}
    <box style="border-top:2px solid #5c2c16;padding:16px 6px 0">
      <row no-stack>
        <col><p style="font-family:${SANS};font-size:16px;line-height:24px;font-weight:bold;color:#5c2c16;margin:0">Order total (free tracked shipping)</p></col>
        <col width="80px"><p style="font-family:${SANS};font-size:18px;line-height:24px;font-weight:bold;color:#5c2c16;text-align:right;margin:0">£95.00</p></col>
      </row>
    </box>
  </box>

  <box class="brew-v" style="background-color:#f2e6d8;border-radius:0 0 16px 16px;padding:24px 36px">
    <row gap="18px" valign="middle" no-stack>
      <col width="68px"><img src="cid:brew" width="68" height="68" alt=""></col>
      <col>
        <h2 style="font-family:${SERIF};font-size:20px;line-height:28px;font-weight:normal;color:#5c2c16;margin:0 0 6px">Steeping notes</h2>
        <p style="font-family:${SANS};font-size:15px;line-height:23px;color:#3b3530;margin:0">Use 85°C water for oolong and jasmine, 95°C for roasted hojicha and chai. <a href="https://example.com/steep" style="color:#5c2c16;font-weight:bold">Read full steep chart</a>.</p>
      </col>
    </row>
  </box>

  <box style="padding:24px 32px 36px;text-align:center">
    <p style="font-family:${SANS};font-size:13px;line-height:20px;color:#6e6258;margin:0 0 4px">Saffron &amp; Clay Tea House, 18 Abbey Green, Bath BA1 1NW</p>
    <p style="font-family:${SANS};font-size:13px;line-height:20px;color:#6e6258;margin:0"><a href="https://example.com/unsub" style="color:#5c2c16">Manage email preferences</a></p>
  </box>
</body>
`;

  return {
    id: 'wren-visual',
    label: 'Little Wren REBUILT visually (6 products + 3-tier media + dark)',
    entry: 'emails/WrenVisual.mah',
    host: memHost({ 'emails/WrenVisual.mah': mah }),
    data: null,
  };
}

/** 4. Every `.mah` element, row variant, grid, list, divider, table, menu, social, VML bg, hide-on, gap sharing. */
export function makeEverythingElements() {
  const css = `
.email { background-color: #f5f7fa; padding: 16px; }
.sec { background-color: #ffffff; border: 1px solid #dde4ec; border-radius: 8px; padding: 18px 20px; margin: 0 0 14px; }
.t { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; color: #24303c; margin: 0; }
.h { font-family: Arial, Helvetica, sans-serif; font-size: 20px; line-height: 28px; font-weight: bold; color: #1b365d; margin: 0 0 10px; }
.cta { background-color: #1b365d; color: #ffffff; border-radius: 8px; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; font-weight: bold; text-decoration: none; padding: 10px 20px; margin: 0 0 10px; }
.pill { border-radius: 99px; background-color: #0e7c66; }
.line { background-color: #ffffff; color: #1b365d; border: 2px solid #1b365d; }
.blue { background-color: #dcecf5; padding: 12px; }
.sand { background-color: #f3d9b1; padding: 12px; }
.green { background-color: #e3f1e3; padding: 12px; }
.gapm { margin: 24px 0; }
@media (max-width: 991px) {
  .sec { padding: 16px; }
  .h { font-size: 18px; line-height: 26px; }
}
@media (max-width: 767px) {
  .email { padding: 8px; }
  .sec { padding: 14px 12px; margin-bottom: 10px; }
  .gapm { margin: 8px 0; }
}
`;

  const mah = `<head>
  <title>All .mah Elements &amp; Layouts Benchmark</title>
  <link rel="stylesheet" href="../styles/all.css">
</head>
<body class="email" width="700" stack-at="767px">
  <box class="sec">
    <h1 class="h" style="font-size:28px;line-height:36px">Every .mah Element Showcase</h1>
    <p class="t"><b>Bold</b> <i>italic</i> <u>underline</u> <s>strike</s> <small>small</small> x<sup>2</sup> H<sub>2</sub>O <a href="https://example.com">link</a></p>
  </box>
  <box class="sec">
    <h2 class="h">Buttons (rounded, pill, outline, full-on mobile)</h2>
    <btn class="cta" href="https://example.com/1">Auto width</btn>
    <btn class="cta pill" href="https://example.com/2" width="240" full-at="767px">Pill 240px full mobile</btn>
    <btn class="cta line" href="https://example.com/3" width="240" align="center">Outlined centered</btn>
  </box>
  <box class="sec">
    <h2 class="h">Lists, Dividers &amp; Blockquote</h2>
    <ul class="t" style="padding-left:28px;margin-bottom:12px"><li>First bullet item</li><li>Second bullet item wrapping cleanly across narrow screens</li></ul>
    <ol class="t" style="padding-left:28px;margin-bottom:12px" start="3"><li>Numbered item three</li><li>Numbered item four</li></ol>
    <hr style="border:0;border-top:2px solid #0e7c66;margin:12px 0">
    <blockquote style="margin:0;padding:14px 18px;background-color:#f4f6f8;font-style:italic"><p class="t">A quoted callout paragraph inside a styled blockquote.</p></blockquote>
  </box>
  <box class="sec">
    <h2 class="h">Data Table, Menu &amp; Social</h2>
    <table stripe="#f2f5f8" lines="1px solid #cfd8e3" cell-padding="8px 12px" width="100%" class="t" style="margin-bottom:14px">
      <tr><th align="left">Item</th><th align="left">Qty</th><th align="right">Price</th></tr>
      <tr><td>Starter kit</td><td>1</td><td align="right">£15</td></tr>
      <tr><td>Refill pack</td><td>2</td><td align="right">£24</td></tr>
      <tr><td colspan="2"><b>Total</b></td><td align="right"><b>£39</b></td></tr>
    </table>
    <menu separator="|" align="center" class="t" style="margin-bottom:12px">
      <a href="https://example.com/a">Home</a><a href="https://example.com/b">Shop</a><a href="https://example.com/c">Support</a>
    </menu>
    <social size="28" gap="12px" align="center">
      <a href="https://example.com/s1" icon="cid:tile" title="One"></a>
      <a href="https://example.com/s2" icon="cid:tile" title="Two"></a>
      <a href="https://example.com/s3" icon="cid:tile" title="Three"></a>
    </social>
  </box>
  <box class="sec" height="160" valign="middle" style="background-color:#1b365d;background-image:url(cid:bg);background-size:cover;background-position:center;text-align:center">
    <p class="t" style="color:#ffffff;font-size:20px;line-height:28px;font-weight:bold">Background image banner (VML for Outlook)</p>
  </box>
  <box class="sec">
    <h2 class="h">Rows: stack, no-stack, RTL, fluid, nested, 3-col Grid</h2>
    <row gap="12px" style="margin-bottom:12px"><col width="33%"><box class="blue"><p class="t">One third</p></box></col><col width="67%"><box class="sand"><p class="t">Two thirds</p></box></col></row>
    <row gap="12px" dir="rtl" style="margin-bottom:12px"><col><box class="blue"><p class="t">RTL first</p></box></col><col><box class="green"><p class="t">RTL second</p></box></col></row>
    <row gap="12px" fluid style="margin-bottom:12px"><col><box class="sand"><p class="t">Fluid A</p></box></col><col><box class="green"><p class="t">Fluid B</p></box></col></row>
    <grid cols="3" gap="10px">
      <box class="blue"><p class="t">G1</p></box>
      <box class="sand"><p class="t">G2</p></box>
      <box class="green"><p class="t">G3</p></box>
      <box class="blue"><p class="t">G4</p></box>
      <box class="sand"><p class="t">G5</p></box>
    </grid>
  </box>
  <box class="sec">
    <h2 class="h">Visibility &amp; Responsive Gap Sharing</h2>
    <box class="blue" style="margin:0 0 16px"><p class="t">Always visible top</p></box>
    <box class="sand" style="margin:16px 0" hide-on="mobile"><p class="t">Desktop only middle</p></box>
    <box class="green" style="margin:16px 0" hide-on="desktop"><p class="t">Mobile only middle</p></box>
    <box class="gapm blue"><p class="t">Gap 24px desktop / 8px mobile A</p></box>
    <box class="gapm sand"><p class="t">Gap 24px desktop / 8px mobile B</p></box>
  </box>
</body>
`;

  return {
    id: 'everything-elements',
    label: 'All .mah elements (tables, lists, VML, fluid, RTL, grid, gaps)',
    entry: 'emails/Everything.mah',
    host: memHost({ 'styles/all.css': css, 'emails/Everything.mah': mah }),
    data: null,
  };
}

/** 5. 10-section landing email built 100% visually from scratch (zero external CSS, heavy inline + `el-N` media rules). */
export function makeVisualScratch() {
  const F = 'Arial, Helvetica, sans-serif';
  const sections = Array.from({ length: 10 }, (_, i) => {
    const bg = i % 2 === 0 ? '#ffffff' : '#f4f7fb';
    const accent = ['#0b6bcb', '#0e7c66', '#9a3412', '#5b21b6', '#1b365d'][i % 5];
    return `<box class="b-${i + 1}" style="background-color:${bg};border-bottom:1px solid #e2e8f0;padding:28px 30px">
    <p class="ey-${i + 1}" style="font-family:${F};font-size:12px;line-height:16px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:${accent};margin:0 0 6px">CHAPTER ${i + 1}</p>
    <h2 class="hh-${i + 1}" style="font-family:${F};font-size:22px;line-height:30px;font-weight:bold;color:#162a42;margin:0 0 10px">Visually styled feature section ${i + 1}</h2>
    <p class="pp-${i + 1}" style="font-family:${F};font-size:15px;line-height:24px;color:#334e68;margin:0 0 14px">Every block here was styled directly in the visual inspector with inline properties and per-element device overrides across desktop, tablet, and mobile.</p>
    <row gap="14px">
      <col width="50%"><box class="c-${i * 2 + 1}" style="background-color:#ffffff;border:1px solid #d9e2ec;border-radius:8px;padding:16px"><p style="font-family:${F};font-size:14px;line-height:21px;color:#334e68;margin:0">Left detail card for chapter ${i + 1} with repeated typography.</p></box></col>
      <col width="50%"><box class="c-${i * 2 + 2}" style="background-color:#ffffff;border:1px solid #d9e2ec;border-radius:8px;padding:16px"><p style="font-family:${F};font-size:14px;line-height:21px;color:#334e68;margin:0">Right detail card for chapter ${i + 1} with repeated typography.</p></box></col>
    </row>
  </box>`;
  });

  const mediaRules = `
    @media screen and (min-width: 992px) {
      ${Array.from({ length: 10 }, (_, i) => `.b-${i + 1} { padding: 32px 36px; }`).join('\n      ')}
    }
    @media (max-width: 991px) {
      ${Array.from({ length: 10 }, (_, i) => `.b-${i + 1} { padding: 22px 20px; } .hh-${i + 1} { font-size: 20px; line-height: 28px; }`).join('\n      ')}
    }
    @media (max-width: 767px) {
      ${Array.from({ length: 10 }, (_, i) => `.b-${i + 1} { padding: 16px 14px; } .hh-${i + 1} { font-size: 18px; line-height: 25px; } .pp-${i + 1} { font-size: 14px; line-height: 21px; }`).join('\n      ')}
      ${Array.from({ length: 20 }, (_, i) => `.c-${i + 1} { padding: 12px; }`).join('\n      ')}
    }
  `;

  const mah = `<head>
  <title>Built 100% Visually From Scratch</title>
  <style>${mediaRules}</style>
</head>
<body width="680" stack-at="767px" style="background-color:#edf2f7;padding:16px">
  <box style="background-color:#162a42;border-radius:12px 12px 0 0;padding:34px 30px;text-align:center">
    <h1 style="font-family:${F};font-size:30px;line-height:38px;font-weight:bold;color:#ffffff;margin:0 0 12px">100% Visual-Editor Landing Email</h1>
    <p style="font-family:${F};font-size:16px;line-height:24px;color:#cbd5e1;margin:0 0 20px">Zero shared stylesheet classes—pure inline properties plus 50 generated per-element media rules.</p>
    <btn href="https://example.com/start" width="220" align="center" full-at="767px" style="background-color:#0b6bcb;color:#ffffff;border-radius:8px;font-family:${F};font-size:16px;line-height:24px;font-weight:bold;text-decoration:none;padding:12px 24px">Get started</btn>
  </box>
  ${sections.join('\n  ')}
</body>
`;

  return {
    id: 'visual-scratch',
    label: '100% visual-editor email (zero CSS classes, 50 el-N media rules)',
    entry: 'emails/VisualScratch.mah',
    host: memHost({ 'emails/VisualScratch.mah': mah }),
    data: null,
  };
}

/** 6. 20-product e-commerce catalog (Gmail 102 KB clipping stress test!). */
export function makeEcommerce20() {
  const css = `
.bg { background-color: #f6f6f6; padding: 12px; }
.head { background-color: #111827; padding: 28px 24px; border-radius: 10px 10px 0 0; text-align: center; }
.h1 { font-family: Arial, Helvetica, sans-serif; font-size: 30px; line-height: 36px; font-weight: bold; color: #ffffff; margin: 0 0 8px; }
.sub { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; color: #d1d5db; margin: 0; }
.cat { background-color: #ffffff; padding: 20px; }
.pcard { background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px; margin: 0 0 14px; }
.tag { font-family: Arial, Helvetica, sans-serif; font-size: 11px; line-height: 15px; font-weight: bold; color: #b91c1c; text-transform: uppercase; letter-spacing: 0.6px; margin: 0 0 4px; }
.pname { font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 22px; font-weight: bold; color: #111827; margin: 0 0 4px; }
.pdesc { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 19px; color: #4b5563; margin: 0 0 10px; }
.price { font-family: Arial, Helvetica, sans-serif; font-size: 17px; line-height: 22px; font-weight: bold; color: #047857; margin: 0 0 10px; }
.old { color: #9ca3af; font-weight: normal; text-decoration: line-through; font-size: 13px; }
.buy { background-color: #111827; color: #ffffff; border-radius: 6px; font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 18px; font-weight: bold; text-decoration: none; padding: 8px 14px; }
@media (max-width: 991px) {
  .cat { padding: 16px; }
  .pcard { padding: 12px; }
}
@media (max-width: 767px) {
  .bg { padding: 6px; }
  .h1 { font-size: 24px; line-height: 30px; }
  .cat { padding: 12px; }
  .pcard { padding: 12px; margin-bottom: 10px; }
  .pname { font-size: 15px; line-height: 20px; }
}
@media (prefers-color-scheme: dark) {
  .bg { background-color: #0d1117; }
  .cat { background-color: #161b22; }
  .pcard { background-color: #1f2630; border-color: #30363d; }
  .pname { color: #f0f6fc; }
  .pdesc { color: #9ca3af; }
}
`;

  const tags = ['BESTSELLER', 'LIMITED', 'NEW IN', '20% OFF', 'STAFF PICK'];
  const rows = [];
  for (let r = 0; r < 10; r++) {
    const a = r * 2 + 1;
    const b = r * 2 + 2;
    const card = (n) => `<box class="pcard" style="${n % 4 === 0 ? 'border-color:#fca5a5;background-color:#fffafa' : ''}">
        <img src="cid:p${(n % 4) + 1}" width="260" height="140" alt="Product ${n}" style="margin:0 auto 10px">
        <p class="tag">${tags[n % tags.length]}</p>
        <p class="pname">Studio Essential Item #${n}</p>
        <p class="pdesc">Durable everyday piece crafted in small batches with a two-year guarantee.</p>
        <p class="price">£${19 + n * 3}.00 <span class="old">£${29 + n * 3}.00</span></p>
        <btn class="buy" href="https://example.com/sku/${n}" width="140" full-at="767px">Shop item #${n}</btn>
      </box>`;
    rows.push(`<row gap="14px"><col width="50%">${card(a)}</col><col width="50%">${card(b)}</col></row>`);
  }

  const mah = `<head>
  <title>Seasonal Catalog — 20 Featured Picks</title>
  <link rel="stylesheet" href="../styles/shop.css">
</head>
<body class="bg" width="660" stack-at="767px">
  <box class="head">
    <h1 class="h1">Winter Studio Edit — 20 Picks</h1>
    <p class="sub">High-repetition e-commerce grid testing Gmail 102 KB clipping limits.</p>
  </box>
  <box class="cat">
    ${rows.join('\n    ')}
  </box>
</body>
`;

  return {
    id: 'ecommerce-20',
    label: 'E-commerce 20-product catalog (102 KB clipping stress)',
    entry: 'emails/Shop20.mah',
    host: memHost({ 'styles/shop.css': css, 'emails/Shop20.mah': mah }),
    data: null,
  };
}

/** 7. Long-form editorial newsletter digest (10 articles, phone-text, trim-end, link-hover). */
export function makeEditorialDigest() {
  const css = `
.page { background-color: #f9f7f3; padding: 16px; }
.sheet { background-color: #ffffff; padding: 32px 36px; border: 1px solid #e7e1d7; }
.mast { font-family: Georgia, serif; font-size: 28px; line-height: 36px; font-weight: bold; color: #1f2937; margin: 0 0 6px; }
.kicker { font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 16px; font-weight: bold; color: #9a3412; text-transform: uppercase; letter-spacing: 1px; margin: 0 0 6px; }
.art-h { font-family: Georgia, serif; font-size: 21px; line-height: 29px; font-weight: bold; color: #111827; margin: 0 0 10px; }
.copy { font-family: Georgia, serif; font-size: 15px; line-height: 25px; color: #374151; margin: 0 0 14px; }
.meta { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 19px; color: #6b7280; margin: 0 0 16px; }
.quote { background-color: #faf6ef; border-left: 3px solid #9a3412; padding: 12px 16px; margin: 0 0 14px; font-style: italic; }
.sep { border-top: 1px solid #e5dfd5; margin: 20px 0; }
@media (max-width: 767px) {
  .page { padding: 6px; }
  .sheet { padding: 20px 16px; }
  .mast { font-size: 24px; line-height: 30px; }
  .art-h { font-size: 19px; line-height: 26px; }
}
`;

  const articles = Array.from({ length: 10 }, (_, i) => `
    <p class="kicker">DISPATCH ${String(i + 1).padStart(2, '0')}</p>
    <h2 class="art-h"${i % 3 === 0 ? ' style="color:#7c2d12"' : ''}>Long-form engineering story #${i + 1}: compact rendering in constrained clients</h2>
    <p class="copy">Designing resilient HTML email typography requires balancing inherited text properties, Outlook table resets, and responsive breakpoints without duplicating hundreds of kilobytes of inline styles.</p>
    ${i % 3 === 1 ? `<blockquote class="quote"><p class="copy" style="margin:0">“Simpler markup renders faster and clips less often across every inbox.”</p></blockquote>` : ''}
    <p class="meta">By Editorial Desk · 4 min read · <a href="https://example.com/issue/${i + 1}">Continue reading</a></p>
    ${i < 9 ? '<hr class="sep">' : ''}`);

  const mah = `<head>
  <title>Weekly Craft Dispatch — Issue #42</title>
  <link rel="stylesheet" href="../styles/digest.css">
</head>
<body class="page" width="640" stack-at="767px" text-color="#374151" link-color="#9a3412" link-hover="#7c2d12" phone-text="16" trim-end>
  <box class="sheet">
    <h1 class="mast">Weekly Craft Dispatch</h1>
    <p class="meta">Issue #42 · Ten essays on email layout, typography, and delivery</p>
    <hr class="sep">
    ${articles.join('\n')}
  </box>
</body>
`;

  return {
    id: 'editorial-digest',
    label: 'Editorial digest (10 articles, phone-text, trim-end, link-hover)',
    entry: 'emails/Digest.mah',
    host: memHost({ 'styles/digest.css': css, 'emails/Digest.mah': mah }),
    data: null,
  };
}

/** 8. Dense transactional invoice / receipt (multi-table striped rows + shipping cols). */
export function makeTransactionalInvoice() {
  const css = `
.bg { background-color: #f3f4f6; padding: 16px; }
.card { background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 24px 28px; margin: 0 0 16px; }
.h1 { font-family: Arial, Helvetica, sans-serif; font-size: 24px; line-height: 32px; font-weight: bold; color: #111827; margin: 0 0 6px; }
.h2 { font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 22px; font-weight: bold; color: #1f2937; margin: 0 0 10px; }
.txt { font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 21px; color: #374151; margin: 0 0 6px; }
.tbl { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 19px; color: #1f2937; margin: 0 0 16px; }
.badge { background-color: #dcfce7; color: #166534; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 16px; font-weight: bold; padding: 4px 10px; border-radius: 12px; }
.btn { background-color: #2563eb; color: #ffffff; border-radius: 6px; font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 20px; font-weight: bold; text-decoration: none; padding: 10px 18px; }
@media (max-width: 640px) {
  .bg { padding: 8px; }
  .card { padding: 16px; }
  .tbl { font-size: 12px; line-height: 17px; }
}
`;

  const lineItems = Array.from({ length: 14 }, (_, i) =>
    `<tr><td>Line item SKU-${1001 + i} (Standard License)</td><td align="center">${1 + (i % 4)}</td><td align="right">£${(12.5 * (1 + (i % 3))).toFixed(2)}</td><td align="right"><b>£${(12.5 * (1 + (i % 3)) * (1 + (i % 4))).toFixed(2)}</b></td></tr>`,
  ).join('\n      ');

  const mah = `<head>
  <title>Invoice #INV-2027-0891</title>
  <link rel="stylesheet" href="../styles/inv.css">
</head>
<body class="bg" width="660" stack-at="640px">
  <box class="card">
    <row valign="middle" no-stack>
      <col><h1 class="h1">Invoice #INV-2027-0891</h1><p class="txt">Issued 2 January 2027 · Due on receipt</p></col>
      <col width="90px" align="right"><span class="badge">PAID</span></col>
    </row>
  </box>
  <box class="card">
    <row gap="16px">
      <col width="50%"><h2 class="h2">Billed to</h2><p class="txt">Northbridge Studio Ltd</p><p class="txt">22 Market Square, Leeds LS1 6AA</p><p class="txt">VAT: GB123456789</p></col>
      <col width="50%"><h2 class="h2">Payment method</h2><p class="txt">Corporate Visa ending in 4242</p><p class="txt">Auth code: 883920</p><p class="txt">Receipt ref: CH_993812A</p></col>
    </row>
  </box>
  <box class="card">
    <h2 class="h2">Itemised charges</h2>
    <table class="tbl" width="100%" stripe="#f9fafb" lines="1px solid #e5e7eb" cell-padding="8px 10px">
      <tr><th align="left">Description</th><th align="center">Qty</th><th align="right">Unit</th><th align="right">Amount</th></tr>
      ${lineItems}
      <tr><td colspan="3" align="right">Subtotal</td><td align="right">£540.00</td></tr>
      <tr><td colspan="3" align="right">VAT (20%)</td><td align="right">£108.00</td></tr>
      <tr><td colspan="3" align="right"><b>Total Paid</b></td><td align="right"><b>£648.00</b></td></tr>
    </table>
    <btn class="btn" href="https://example.com/inv/0891" width="180" full-at="640px">Download PDF</btn>
  </box>
</body>
`;

  return {
    id: 'transactional-invoice',
    label: 'Transactional invoice (14-row striped table + billing cols)',
    entry: 'emails/Invoice.mah',
    host: memHost({ 'styles/inv.css': css, 'emails/Invoice.mah': mah }),
    data: null,
  };
}

/** 9. Heavy multi-branch Velocity template (5 `#if`/`#elseif` branches + `#foreach` loop). */
export function makeVelocityBranches() {
  const css = `
.wrap { background-color: #f0f4f8; padding: 16px; }
.box { background-color: #ffffff; border-radius: 10px; padding: 24px; margin: 0 0 16px; }
.h1 { font-family: Arial, Helvetica, sans-serif; font-size: 26px; line-height: 34px; font-weight: bold; color: #102a43; margin: 0 0 12px; }
.h2 { font-family: Arial, Helvetica, sans-serif; font-size: 19px; line-height: 26px; font-weight: bold; color: #102a43; margin: 0 0 10px; }
.p { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; color: #334e68; margin: 0 0 14px; }
.pill { background-color: #e6f6ff; border-radius: 8px; padding: 16px; margin: 0 0 14px; }
.cta { background-color: #0b6bcb; color: #ffffff; border-radius: 8px; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; font-weight: bold; text-decoration: none; padding: 10px 20px; }
@media (max-width: 767px) {
  .wrap { padding: 8px; }
  .box { padding: 16px; margin-bottom: 12px; }
  .h1 { font-size: 22px; line-height: 28px; }
  .p { font-size: 14px; line-height: 21px; }
}
`;

  const branch = (tier, title, bg, msg) => `<box class="pill" style="background-color:${bg}">
      <h2 class="h2">${title}</h2>
      <p class="p">Hello \${customer.name}, your account is in tier <b>${tier}</b>. ${msg}</p>
      <p class="p" style="margin-bottom:12px">Next renewal: \${customer.renewalDate} · Balance: \${customer.balance}</p>
      <btn class="cta" href="https://example.com/tier/${tier}" width="210" full-at="767px">Manage ${tier} plan</btn>
    </box>`;

  const mah = `## Multi-tier account alert template
#set($greeting = "Account Update")
<head>
  <title>$greeting for \${customer.name}</title>
  <link rel="stylesheet" href="../styles/vel.css">
</head>
<body class="wrap" width="640" stack-at="767px">
  <box class="box">
    <h1 class="h1">$greeting</h1>
    #if($customer.tier == "platinum")
      ${branch('platinum', 'Platinum Concierge Benefits', '#eef2ff', 'Priority 24/7 desk and zero FX fees are active.')}
    #elseif($customer.tier == "gold")
      ${branch('gold', 'Gold Member Summary', '#fefce8', 'You earned triple reward points this quarter.')}
    #elseif($customer.tier == "silver")
      ${branch('silver', 'Silver Member Summary', '#f0fdf4', 'Upgrade to Gold within 14 days to lock in your bonus.')}
    #elseif($customer.tier == "trial")
      ${branch('trial', 'Your 14-day Trial Ends Soon', '#fff7ed', 'Add a payment method before Friday to keep your workspace.')}
    #else
      ${branch('standard', 'Standard Account Summary', '#f1f5f9', 'Everything on your account is up to date.')}
    #end

    <h2 class="h2">Recent activity</h2>
    #foreach($item in $items)
      <box class="pill" style="background-color:#f8fafc;border:1px solid #d9e2ec">
        <row no-stack>
          <col><p class="p" style="margin:0;font-weight:bold">$item.title</p></col>
          <col width="90px"><p class="p" style="margin:0;text-align:right">$item.amount</p></col>
        </row>
      </box>
    #end
  </box>
</body>
`;

  return {
    id: 'velocity-branches',
    label: 'Velocity multi-branch (5 #if/#elseif + #foreach)',
    entry: 'emails/VelocityBranches.mah',
    host: memHost({ 'styles/vel.css': css, 'emails/VelocityBranches.mah': mah }),
    data: {
      customer: { name: 'Sam Patel', tier: 'gold', renewalDate: '1 May 2027', balance: '£1,240.00' },
      items: [
        { title: 'Monthly subscription', amount: '£29.00' },
        { title: 'Extra storage pack', amount: '£9.00' },
        { title: 'Loyalty credit', amount: '-£5.00' },
      ],
    },
  };
}

/** 10. Dark-mode-heavy dual-theme template (35+ dark mode + Outlook.com `[data-ogsc]` rules). */
export function makeDarkModeHeavy() {
  const css = `
.dm-bg { background-color: #f8fafc; padding: 16px; }
.dm-shell { background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; }
.dm-hero { background-color: #e0f2fe; border-radius: 10px; padding: 24px; margin: 0 0 20px; }
.dm-h1 { font-family: Arial, Helvetica, sans-serif; font-size: 28px; line-height: 36px; font-weight: bold; color: #0f172a; margin: 0 0 10px; }
.dm-h2 { font-family: Arial, Helvetica, sans-serif; font-size: 20px; line-height: 28px; font-weight: bold; color: #1e293b; margin: 0 0 8px; }
.dm-p { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; color: #334155; margin: 0 0 14px; }
.dm-muted { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 19px; color: #64748b; margin: 0; }
.dm-card-a { background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px; margin: 0 0 14px; }
.dm-card-b { background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 18px; margin: 0 0 14px; }
.dm-card-c { background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 18px; margin: 0 0 14px; }
.dm-card-d { background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 18px; margin: 0 0 14px; }
.dm-btn { background-color: #0284c7; color: #ffffff; border-radius: 8px; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; font-weight: bold; text-decoration: none; padding: 11px 22px; }
@media (max-width: 767px) {
  .dm-bg { padding: 8px; }
  .dm-shell { padding: 18px 14px; }
  .dm-hero { padding: 18px 14px; }
  .dm-h1 { font-size: 23px; line-height: 30px; }
  .dm-card-a, .dm-card-b, .dm-card-c, .dm-card-d { padding: 14px; margin-bottom: 10px; }
}
@media (prefers-color-scheme: dark) {
  .dm-bg { background-color: #0b1120; }
  .dm-shell { background-color: #111827; border-color: #1f2937; }
  .dm-hero { background-color: #0c2a42; }
  .dm-h1 { color: #f8fafc; }
  .dm-h2 { color: #e2e8f0; }
  .dm-p { color: #cbd5e1; }
  .dm-muted { color: #94a3b8; }
  .dm-card-a { background-color: #1e293b; border-color: #334155; }
  .dm-card-b { background-color: #0f2922; border-color: #115e59; }
  .dm-card-c { background-color: #2b2110; border-color: #78350f; }
  .dm-card-d { background-color: #2f1419; border-color: #7f1d1d; }
  .dm-btn { background-color: #38bdf8; color: #0b1120; }
}
[data-ogsc] .dm-h1 { color: #f8fafc !important; }
[data-ogsc] .dm-h2 { color: #e2e8f0 !important; }
[data-ogsc] .dm-p { color: #cbd5e1 !important; }
[data-ogsb] .dm-shell { background-color: #111827 !important; }
`;

  const mah = `<head>
  <title>Dark Mode Heavy Stress Test</title>
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <link rel="stylesheet" href="../styles/dark.css">
</head>
<body class="dm-bg" width="640" stack-at="767px">
  <box class="dm-shell">
    <box class="dm-hero">
      <h1 class="dm-h1">Dual-Theme Dark Mode Stress Test</h1>
      <p class="dm-p">Verifies that light-to-dark color inversion, borders, cards, buttons, and Outlook.com [data-ogsc] hooks survive every compaction strategy untouched.</p>
      <btn class="dm-btn" href="https://example.com/theme" width="210" full-at="767px">Inspect dark tokens</btn>
    </box>
    <box class="dm-card-a"><h2 class="dm-h2">Slate surface</h2><p class="dm-p">Neutral container card switching from #f1f5f9 to #1e293b in dark mode.</p><p class="dm-muted">Secondary caption text.</p></box>
    <box class="dm-card-b"><h2 class="dm-h2">Emerald surface</h2><p class="dm-p">Positive callout switching from #ecfdf5 to #0f2922 in dark mode.</p><p class="dm-muted">Status: verified.</p></box>
    <box class="dm-card-c"><h2 class="dm-h2">Amber surface</h2><p class="dm-p">Warning notice switching from #fffbeb to #2b2110 in dark mode.</p><p class="dm-muted">Attention required.</p></box>
    <box class="dm-card-d"><h2 class="dm-h2">Rose surface</h2><p class="dm-p">Alert box switching from #fef2f2 to #2f1419 in dark mode.</p><p class="dm-muted">Action deadline.</p></box>
    <box class="dm-card-a"><h2 class="dm-h2">Repeated slate card #2</h2><p class="dm-p">Second neutral card testing class deduplication alongside dark overrides.</p></box>
    <box class="dm-card-b"><h2 class="dm-h2">Repeated emerald card #2</h2><p class="dm-p">Second positive card testing class deduplication alongside dark overrides.</p></box>
  </box>
</body>
`;

  return {
    id: 'dark-mode-heavy',
    label: 'Dark-mode heavy (prefers-color-scheme + [data-ogsc] hooks)',
    entry: 'emails/DarkHeavy.mah',
    host: memHost({ 'styles/dark.css': css, 'emails/DarkHeavy.mah': mah }),
    data: null,
  };
}

/** 11. RTL Arabic layout (`dir="rtl"`, mirrored rows, lists, menus, 3 breakpoints + dark). */
export function makeRtlArabic() {
  const css = `
.rtl-bg { background-color: #f4f6f9; padding: 16px; }
.rtl-card { background-color: #ffffff; border: 1px solid #d9e2ec; border-radius: 10px; padding: 24px; margin: 0 0 16px; }
.rtl-h1 { font-family: Tahoma, Arial, sans-serif; font-size: 26px; line-height: 38px; font-weight: bold; color: #102a43; margin: 0 0 12px; text-align: right; }
.rtl-h2 { font-family: Tahoma, Arial, sans-serif; font-size: 20px; line-height: 30px; font-weight: bold; color: #102a43; margin: 0 0 10px; text-align: right; }
.rtl-p { font-family: Tahoma, Arial, sans-serif; font-size: 16px; line-height: 28px; color: #334e68; margin: 0 0 14px; text-align: right; }
.rtl-list { font-family: Tahoma, Arial, sans-serif; font-size: 15px; line-height: 26px; color: #334e68; margin: 0 0 16px; padding: 0 28px 0 0; }
.rtl-list li { margin-bottom: 8px; }
.rtl-btn { background-color: #0e7c66; color: #ffffff; border-radius: 8px; font-family: Tahoma, Arial, sans-serif; font-size: 16px; line-height: 24px; font-weight: bold; text-decoration: none; padding: 12px 24px; }
.rtl-tint { background-color: #e6f4f1; border-radius: 8px; padding: 16px 20px; margin: 0 0 14px; }
@media (max-width: 767px) {
  .rtl-bg { padding: 8px; }
  .rtl-card { padding: 16px 14px; margin-bottom: 12px; }
  .rtl-h1 { font-size: 22px; line-height: 32px; }
  .rtl-p { font-size: 15px; line-height: 26px; }
}
@media (prefers-color-scheme: dark) {
  .rtl-bg { background-color: #10161e; }
  .rtl-card { background-color: #1a2430; border-color: #2d3d4f; }
  .rtl-h1, .rtl-h2 { color: #ebf2f7; }
  .rtl-p, .rtl-list { color: #cfdce8; }
  .rtl-tint { background-color: #16332d; }
}
`;

  const mah = `<head>
  <title>ملخص الحساب الشهري</title>
  <meta name="preheader" content="راجع أحدث التحديثات وخيارات خطتك الشهرية">
  <link rel="stylesheet" href="../styles/rtl.css">
</head>
<body class="rtl-bg" width="640" lang="ar" dir="rtl" stack-at="767px">
  <box class="rtl-card">
    <h1 class="rtl-h1">مرحباً بك في ملخص حسابك الشهري</h1>
    <p class="rtl-p">تم تحديث بيانات محفظتك بنجاح. يمكنك مراجعة التفاصيل أدناه أو تعديل إعدادات الدفع في أي وقت.</p>
    <row gap="14px" dir="rtl" style="margin-bottom:16px">
      <col width="50%">
        <box class="rtl-tint" style="padding:16px 20px 14px 12px">
          <h2 class="rtl-h2" style="font-size:18px">الرصيد الحالي</h2>
          <p class="rtl-p" style="font-weight:bold;color:#0e7c66;margin:0">٤٨٬٩٢٠ ر.س</p>
        </box>
      </col>
      <col width="50%">
        <box class="rtl-tint" style="background-color:#eef2ff;padding:16px 20px 14px 12px">
          <h2 class="rtl-h2" style="font-size:18px">العائد السنوي</h2>
          <p class="rtl-p" style="font-weight:bold;color:#1d4ed8;margin:0">+٦٫٤٪</p>
        </box>
      </col>
    </row>
    <ul class="rtl-list">
      <li>مراجعة تفاصيل التحويلات الشهرية المعتمدة</li>
      <li>تحديث بيانات المستفيدين عبر البوابة الإلكترونية</li>
      <li>تحميل كشف الحساب بصيغة PDF</li>
    </ul>
    <btn class="rtl-btn" href="https://example.com/ar/account" width="220" align="right" full-at="767px">عرض التفاصيل الكاملة</btn>
  </box>
  <box class="rtl-card" style="text-align:center">
    <menu separator="|" align="center" class="rtl-p" style="margin:0;text-align:center">
      <a href="https://example.com/ar/home">الرئيسية</a>
      <a href="https://example.com/ar/help">المساعدة</a>
      <a href="https://example.com/ar/prefs">الإعدادات</a>
    </menu>
  </box>
</body>
`;

  return {
    id: 'rtl-arabic',
    label: 'RTL Arabic (dir="rtl", mirrored cols, lists, menus, dark)',
    entry: 'emails/RtlArabic.mah',
    host: memHost({ 'styles/rtl.css': css, 'emails/RtlArabic.mah': mah }),
    data: null,
  };
}

/** 12. Localization & long-word stress (German compounds, CJK, unbroken URLs, entities, emojis). */
export function makeL10nLongwords() {
  const css = `
.l-bg { background-color: #f6f7f9; padding: 14px; }
.l-card { background-color: #ffffff; border: 1px solid #dfe5ec; border-radius: 8px; padding: 22px 24px; margin: 0 0 14px; }
.l-h { font-family: Arial, Helvetica, sans-serif; font-size: 22px; line-height: 30px; font-weight: bold; color: #1a202c; margin: 0 0 10px; }
.l-p { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 24px; color: #2d3748; margin: 0 0 12px; }
.l-url { font-family: 'Courier New', Courier, monospace; font-size: 13px; line-height: 20px; color: #0b6bcb; margin: 0 0 12px; }
@media (max-width: 767px) {
  .l-bg { padding: 6px; }
  .l-card { padding: 16px 14px; }
  .l-h { font-size: 19px; line-height: 26px; }
  .l-p { font-size: 14px; line-height: 22px; }
}
`;

  const mah = `<head>
  <title>Localization &amp; Long-Word Overflow Stress — 日本語 / Deutsch / Українська</title>
  <link rel="stylesheet" href="../styles/l10n.css">
</head>
<body class="l-bg" width="620" stack-at="767px">
  <box class="l-card">
    <h1 class="l-h">Deutsch: Donaudampfschifffahrtsgesellschaftskapitän</h1>
    <p class="l-p">Bitte prüfen Sie Ihre Versicherungsbestätigungsnummer und die Rechtsschutzversicherungsgesellschaften-Übersicht für das Geschäftsjahr 2027 — inklusive MwSt. &amp; Gebühren (€1.249,50).</p>
    <p class="l-p">Symbole &amp; Akzente: Zoë, café, naïve, über, £99.00, €120.50, ¼, ½, © 2027, ™ → ✓ ✨ 🚀</p>
  </box>
  <box class="l-card">
    <h2 class="l-h">日本語 &amp; 中文 &amp; 한국어 (CJK wrapping)</h2>
    <p class="l-p">平素より格別のご高配を賜り、厚く御礼申し上げます。2027年度のご契約内容およびお支払い明細をご確認いただけます。</p>
    <p class="l-p">感谢您的持续支持。您的年度账单与安全提醒已准备就绪，请点击下方链接查看完整报告。</p>
    <p class="l-p">안녕하세요. 정기 구독 갱신 내역과 영수증이 발급되었습니다. 언제든지 계정 설정에서 변경하실 수 있습니다.</p>
  </box>
  <box class="l-card">
    <h2 class="l-h">Long unbroken URLs &amp; punctuation safety</h2>
    <p class="l-url"><a href="https://example.com/verify/account/confirmation?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_long_unbroken_segment_0123456789abcdef&amp;utm_source=digest">https://example.com/verify/account/confirmation?token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_long_unbroken_segment_0123456789abcdef</a></p>
    <p class="l-p" style="margin:0">Українська: Дякуємо за підтвердження — усе готово до відправлення &mdash; запитання? Відповідайте на цей лист.</p>
  </box>
</body>
`;

  return {
    id: 'l10n-longwords',
    label: 'L10n & overflow stress (German compounds, CJK, long URLs, emoji)',
    entry: 'emails/L10nStress.mah',
    host: memHost({ 'styles/l10n.css': css, 'emails/L10nStress.mah': mah }),
    data: null,
  };
}

/** 13. Full-bleed VML hero background + rounded CTA overlay + zig-zag alternating feature rows. */
export function makeHeroVmlZigzag() {
  const css = `
.hz-bg { background-color: #eef2f6; padding: 0; }
.hz-hero { background-color: #162a42; background-image: url(cid:heroBg); background-size: cover; background-position: center; padding: 48px 32px; text-align: center; }
.hz-h1 { font-family: Arial, Helvetica, sans-serif; font-size: 32px; line-height: 40px; font-weight: bold; color: #ffffff; margin: 0 0 12px; }
.hz-sub { font-family: Arial, Helvetica, sans-serif; font-size: 17px; line-height: 26px; color: #dbe7f4; margin: 0 0 24px; }
.hz-cta { background-color: #f59e0b; color: #162a42; border-radius: 24px; font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 24px; font-weight: bold; text-decoration: none; padding: 12px 28px; }
.hz-band { background-color: #ffffff; padding: 28px 24px; margin: 0 0 16px; border-radius: 10px; }
.hz-h2 { font-family: Arial, Helvetica, sans-serif; font-size: 21px; line-height: 28px; font-weight: bold; color: #162a42; margin: 0 0 10px; }
.hz-p { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; color: #334e68; margin: 0 0 12px; }
.hz-btn2 { background-color: #162a42; color: #ffffff; border-radius: 6px; font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 20px; font-weight: bold; text-decoration: none; padding: 9px 18px; }
@media (max-width: 991px) {
  .hz-hero { padding: 36px 22px; }
  .hz-h1 { font-size: 28px; line-height: 36px; }
  .hz-band { padding: 22px 18px; }
}
@media (max-width: 767px) {
  .hz-hero { padding: 28px 16px; }
  .hz-h1 { font-size: 24px; line-height: 31px; }
  .hz-band { padding: 18px 14px; margin-bottom: 12px; }
}
`;

  const mah = `<head>
  <title>Full-Bleed VML Hero &amp; Zig-Zag Feature Rows</title>
  <link rel="stylesheet" href="../styles/hz.css">
</head>
<body class="hz-bg" width="660" stack-at="767px">
  <box class="hz-hero" max-width="full" height="280" valign="middle">
    <h1 class="hz-h1">Full-Bleed Hero Over VML Background</h1>
    <p class="hz-sub">Rounded VML button centered over a VML background rectangle for Classic Outlook plus responsive breakpoints.</p>
    <btn class="hz-cta" href="https://example.com/explore" width="220" align="center" full-at="767px">Explore features</btn>
  </box>
  <box style="padding:20px 12px">
    <box class="hz-band">
      <row gap="20px" valign="middle">
        <col width="45%"><img src="cid:feat1" width="260" height="170" alt="Feature one"></col>
        <col width="55%">
          <h2 class="hz-h2">1. Image left, copy right</h2>
          <p class="hz-p">Standard two-column editorial row that stacks cleanly with image on top on narrow screens.</p>
          <btn class="hz-btn2" href="https://example.com/f1" width="160">Learn more</btn>
        </col>
      </row>
    </box>
    <box class="hz-band">
      <row gap="20px" valign="middle" dir="rtl">
        <col width="45%"><img src="cid:feat2" width="260" height="170" alt="Feature two"></col>
        <col width="55%">
          <div dir="ltr">
            <h2 class="hz-h2">2. Zig-zag: copy left, image right on desktop</h2>
            <p class="hz-p">Uses RTL row reversal so the image still leads when stacked on phones without duplicating markup.</p>
            <btn class="hz-btn2" href="https://example.com/f2" width="160">See workflow</btn>
          </div>
        </col>
      </row>
    </box>
    <box class="hz-band" style="margin-bottom:0">
      <row gap="20px" valign="middle">
        <col width="45%"><img src="cid:feat3" width="260" height="170" alt="Feature three"></col>
        <col width="55%">
          <h2 class="hz-h2">3. Image left, copy right (custom tint)</h2>
          <p class="hz-p" style="color:#1b365d">Third alternating band with a subtle per-element color override to test delta preservation.</p>
          <btn class="hz-btn2" href="https://example.com/f3" width="160" style="background-color:#0e7c66">Get started</btn>
        </col>
      </row>
    </box>
  </box>
</body>
`;

  return {
    id: 'hero-vml-zigzag',
    label: 'Full-bleed VML hero + rounded CTA + zig-zag RTL rows',
    entry: 'emails/HeroVmlZigzag.mah',
    host: memHost({ 'styles/hz.css': css, 'emails/HeroVmlZigzag.mah': mah }),
    data: null,
  };
}

/** 14. Deeply nested conditional hiding (`hide-on="desktop"` / `hide-on="mobile"` containing btn, fluid row, menu, bg). */
export function makeNestedHiding() {
  const css = `
.nh-bg { background-color: #f3f5f8; padding: 14px; }
.nh-card { background-color: #ffffff; border: 1px solid #d7e0ea; border-radius: 10px; padding: 20px; margin: 0 0 16px; }
.nh-desk { background-color: #e6f2fb; border-radius: 8px; padding: 20px; margin: 0 0 16px; }
.nh-mob { background-color: #e6f7f1; border-radius: 8px; padding: 16px; margin: 0 0 16px; }
.nh-h { font-family: Arial, Helvetica, sans-serif; font-size: 20px; line-height: 28px; font-weight: bold; color: #1b365d; margin: 0 0 8px; }
.nh-p { font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 23px; color: #24303c; margin: 0 0 12px; }
.nh-btn { background-color: #0b6bcb; color: #ffffff; border-radius: 8px; font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 22px; font-weight: bold; text-decoration: none; padding: 10px 20px; }
@media (max-width: 767px) {
  .nh-bg { padding: 8px; }
  .nh-card { padding: 16px; margin-bottom: 12px; }
  .nh-mob { padding: 14px; margin-bottom: 12px; }
}
`;

  const mah = `<head>
  <title>Deeply Nested Conditional Hiding Stress Test</title>
  <link rel="stylesheet" href="../styles/nh.css">
</head>
<body class="nh-bg" width="640" stack-at="767px">
  <box class="nh-card">
    <h1 class="nh-h">Conditional Hiding &amp; Gap Collapse Stress</h1>
    <p class="nh-p">Verifies desktop-only and mobile-only subtrees containing buttons, fluid rows, menus, and shared margins.</p>
  </box>

  <box class="nh-desk" hide-on="mobile">
    <h2 class="nh-h">Desktop-only dashboard banner</h2>
    <row gap="16px" fluid style="margin-bottom:14px">
      <col><box style="background-color:#ffffff;padding:14px;border-radius:6px"><p class="nh-p" style="margin:0">Desktop fluid column A</p></box></col>
      <col><box style="background-color:#ffffff;padding:14px;border-radius:6px"><p class="nh-p" style="margin:0">Desktop fluid column B</p></box></col>
    </row>
    <menu separator="|" align="left" class="nh-p" style="margin:0 0 14px">
      <a href="https://example.com/d1">Reports</a><a href="https://example.com/d2">Exports</a><a href="https://example.com/d3">API</a>
    </menu>
    <btn class="nh-btn" href="https://example.com/desktop" width="220">Open desktop suite</btn>
  </box>

  <box class="nh-mob" hide-on="desktop">
    <h2 class="nh-h" style="color:#0e7c66">Mobile-only compact card</h2>
    <p class="nh-p">Shown only below 767px—never visible in Classic Outlook or desktop browsers, and should emit zero VML.</p>
    <row gap="10px" fluid style="margin-bottom:12px">
      <col><box style="background-color:#ffffff;padding:12px;border-radius:6px"><p class="nh-p" style="margin:0">Quick tap A</p></box></col>
      <col><box style="background-color:#ffffff;padding:12px;border-radius:6px"><p class="nh-p" style="margin:0">Quick tap B</p></box></col>
    </row>
    <btn class="nh-btn" href="https://example.com/mobile" width="200" style="background-color:#0e7c66" full-at="767px">Open mobile app</btn>
  </box>

  <box class="nh-card" style="margin-bottom:0">
    <p class="nh-p" style="margin:0">Shared footer block below both hidden variants—its top gap must stay consistent on desktop and mobile.</p>
  </box>
</body>
`;

  return {
    id: 'nested-hiding',
    label: 'Nested hide-on desktop/mobile (btn, fluid row, menu, gaps)',
    entry: 'emails/NestedHiding.mah',
    host: memHost({ 'styles/nh.css': css, 'emails/NestedHiding.mah': mah }),
    data: null,
  };
}

