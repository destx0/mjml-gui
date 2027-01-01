'use strict';

/**
 * The example behind "Try an example": four small templates with eight test
 * cases, a few planted mistakes, and a stand-in for the agent. It knows only
 * those mistakes, and leaves one half done and breaks something the first
 * time, so that checking has something to find.
 */
const fs = require('node:fs');
const path = require('node:path');

const TEMPLATES = [
  ['plan-ready', 'Your plan is ready', 'Your options are in one place. Have a look and choose what suits you.', 'Review plan'],
  ['yearly-statement', 'Your yearly statement', 'This is how your plan did in the last twelve months.', 'See statement'],
  ['payment-reminder', 'A payment is due', 'You can pay online in a minute.', 'Pay now'],
  ['welcome', 'Welcome to your plan', 'Good to have you with us. Here is what you can do first.', 'Get started today'],
];
const CASES = [
  ['Standard', {}],
  ['No savings', { savings: '' }],
  ['Long name', { name: 'Alexandria Featherstonehaugh-Cholmondeley' }],
  ['Large amount', { savings: '£12,480,000.00' }],
  ['Three plans', { plans: ['Plan B, £2,400', 'Plan C, £3,150'] }],
  ['Payment overdue', { overdue: true }],
  ['No end date', { endDate: null }],
  ['New customer', { savings: '£0', isNew: true }],
];
const BASE = { name: 'Sam', savings: '£20,000', age: '66', endDate: '1 May 2031', plans: [], overdue: false, isNew: false };

const html = ([name, title, intro, button]) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  .space { height: 40px; }
  @media (max-width: 480px) {
    .space { height: 56px !important; }
    .in { padding: 20px !important; }
  }
</style>
</head>
<body style="margin:0;background:#eef1f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef1f5"><tr><td align="center" style="padding:20px 0">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:600px">
  <tr><td class="in" style="padding:28px;font-family:Arial,sans-serif;font-size:16px;line-height:24px;color:#222222">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="110" bgcolor="#1c5d99" style="height:110px;border-radius:10px;color:#ffffff;font-size:22px;padding-left:20px"><img src="cid:logo" width="96" height="40" style="display:block;width:96px;height:40px"></td></tr></table>
    <h1 style="margin:22px 0 12px;font-size:26px;line-height:32px">${title}, $name</h1>
    <p style="margin:0 0 16px">${intro}</p>
#if($overdue)
    <p style="margin:0 0 16px;padding:12px 16px;background:#fdecea;color:#8a1c12">Your last payment hasn't reached us yet.</p>
#end
#if($isNew)
    <p style="margin:0 0 16px">Your first statement comes in three months.</p>
#end
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:16px">
#if($savings != "")
      <tr><td style="padding:10px 0;border-top:1px solid #dde2e8">Savings</td><td align="right" style="padding:10px 0;border-top:1px solid #dde2e8"><b>$savings</b></td></tr>
#end
#foreach($plan in $plans)
      <tr><td colspan="2" style="padding:10px 0;border-top:1px solid #dde2e8">$plan</td></tr>
#end
    </table>
    <p style="margin:12px 0 0">Your plan ends on $endDate.</p>
    <p style="margin:12px 0 0">Retirement age $age</p>
    <div class="space" style="font-size:0;line-height:0">&nbsp;</div>
    <a href="https://example.com/${name}" style="display:inline-block;background:#1c5d99;color:#ffffff;font-weight:bold;text-decoration:none;padding:13px 26px;border-radius:8px">${button}</a>
    <p style="margin:32px 0 0;font-size:10px;line-height:14px;color:#667085">You get this email because you have a plan with us.</p>
  </td></tr>
</table>
</td></tr></table>
</body>
</html>
`;

/** Writes the emails as they are at first: the arguments of email_review_create. */
function write(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const t of TEMPLATES) fs.writeFileSync(path.join(dir, `${t[0]}.vm`), html(t));
  return {
    title: 'Example: four plan emails',
    templates: TEMPLATES.map(([name]) => ({ path: path.join(dir, `${name}.vm`) })),
    cases: CASES.map(([name, own]) => ({ name, values: { ...BASE, ...own } })),
    clients: ['gmail', 'gmail-app.iphone', 'apple-mail.iphone', 'outlook-com'],
    findings: [{ title: 'Gap above the button is 56 px on phones', detail: 'It is 40 on a desktop; 24 would suit a phone.', element: 'button', show: [{ gap: ['"Retirement age"', 'button'], label: '56 px here; 24 would suit a phone', case: 'Standard', client: 'gmail-app.iphone' }, { element: 'button', label: 'It looks lost this far down', client: 'gmail-app.iphone' }], check: { item: '"Retirement age"', property: 'gap-below', max: 30 }, clients: ['gmail-app.iphone', 'apple-mail.iphone'], rule: 'button-gap' }],
  };
}

/** Edits them as an agent would: the arguments of email_review_update. */
function answer(dir, asked, round) {
  const first = round < 2;
  const edit = (names, change) => {
    for (const [name] of TEMPLATES) {
      if (!names.includes(name)) continue;
      const file = path.join(dir, `${name}.vm`);
      fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8'), name));
    }
  };
  const done = asked.map((p) => {
    const names = p.where.map((w) => path.basename(w.path, '.vm'));
    // Tried out in the Inspector: just that, on its line.
    if (p.exact_changes?.length) {
      let made = 0;
      edit(names, (s) => {
        const lines = s.split('\n');
        for (const { line, from, to } of p.exact_changes) {
          if (!from || !to || !lines[line - 1]?.includes(from)) continue;
          lines[line - 1] = lines[line - 1].replace(from, () => to);
          made++;
        }
        return lines.join('\n');
      });
      return { id: p.id, reply: made ? 'Just as you tried it.' : 'I am only a stand-in: I can only swap one value for another on its line.' };
    }
    if (/^Gap above the button/.test(p.title)) {
      edit(names, (s, name) => {
        if (first && name === 'payment-reminder') return s;
        const fixed = s.replace('height: 56px !important', 'height: 24px !important');
        // The slip: a width that is too small for these words.
        return first && name === 'welcome' ? fixed.replace('padding:13px 26px;border-radius:8px', 'padding:13px 26px;border-radius:8px;width:90px') : fixed;
      });
      return { id: p.id, reply: '24 px on phones now, still 40 on a desktop.', show: [{ gap: ['"Retirement age"', 'button'], label: 'This is the distance I changed', client: 'gmail-app.iphone' }] };
    }
    if (/alt text/.test(p.title)) {
      edit(names, (s) => s.replace('<img src="cid:logo" width', '<img src="cid:logo" alt="Our logo" width'));
      return { id: p.id, reply: 'The logo says "Our logo" when pictures are off.' };
    }
    if (/Velocity code/.test(p.title)) {
      edit(names, (s) => s.replace('    <p style="margin:12px 0 0">Your plan ends on $endDate.</p>\n', '#if($endDate)\n    <p style="margin:12px 0 0">Your plan ends on $endDate.</p>\n#end\n'));
      return { id: p.id, reply: 'Without an end date that line is left out.' };
    }
    if (/very small/.test(p.title)) {
      edit(names, (s) => s.replace('font-size:10px;line-height:14px', 'font-size:12px;line-height:18px'));
      return { id: p.id, reply: 'The small print is 12 px now.', show: [{ element: '"You get this email"', label: 'This line' }] };
    }
    if (/space below|width|height|Button/.test(p.title)) {
      edit(names, (s) => s.replace(';width:90px', ''));
      return { id: p.id, reply: 'The button is as wide as its words again.' };
    }
    if (p.element?.kind === 'text') {
      edit(names, (s) => s.replace('font-size:26px;line-height:32px', 'font-size:30px;line-height:36px'));
      return { id: p.id, reply: 'I am only a stand-in and can’t read what you wrote, so I made the heading larger to show you a change.' };
    }
    return { id: p.id, reply: 'I am only a stand-in: this one I can’t do. A real agent reads your words.' };
  });
  return { done, summary: 'Changed the emails as you asked.' };
}

/** What it says when it is written to. */
function reply(messages) {
  const about = messages.flatMap((m) => m.about ?? []).map((g) => g.element ?? g.test_case ?? g.problem ?? g.client ?? (g.template && path.basename(g.template)));
  const pictures = messages.reduce((n, m) => n + (m.pictures?.length ?? 0), 0);
  return [`I got ${messages.length === 1 ? 'your message' : `your ${messages.length} messages`}${pictures ? `, with ${pictures} picture${pictures === 1 ? '' : 's'}` : ''}.`, about.length && `You tagged: ${about.join(', ')}.`, 'I am only a stand-in, so I can’t act on it. A real agent reads this and answers here.'].filter(Boolean).join(' ');
}

module.exports = { write, answer, reply };
