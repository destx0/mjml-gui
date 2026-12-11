/**
 * The demo email: a Nest "Are you ready to start taking your money?"
 * retirement-options email, rebuilt with mahMail's own components (no raw
 * HTML), so a new project shows off what the editor can do.
 *
 * - Velocity the way Marketo / Xpression templates write it: Java string
 *   checks (`$ifMemberInFad.equalsIgnoreCase("true")`), nested
 *   `#if` / `#elseif` / `#else`, conditions inside icon cards and columns
 * - Sample data with four member scenarios (Preview with data)
 * - The Nest type scale as text styles (`fs-32` … `fs-12`)
 * - Icon cards, rounded cards, a two-column row, buttons
 * - A linked component for the footer
 *
 * Images are clean `cid:` references named like the production template's
 * (`cid:logo`, `cid:Banner`…) at its sizes: the canvas shows a labelled
 * placeholder until a matching file (`assets/logo.png`) is added.
 */
import type { Preset } from '../library/context';
import type { WebFont } from '../webFonts';
import { linkStyleCss } from '../richText';
import { ARIAL, NEST, STARTER_TEXT_STYLES } from './starterStyles';

export const DEMO_FOOTER_NAME = 'Nest footer';

/**
 * The demo project's web fonts (its `fonts.json`): the brand's Hurme,
 * served by the app from `fonts/hurme/` when those (licensed, untracked)
 * files are there. Projects list their own fonts; nothing is global.
 */
export const DEMO_FONTS: WebFont[] = [
  {
    family: 'Hurme Geometric Sans 4',
    fallback: 'Mulish, Arial, sans-serif',
    faces: [
      { url: 'fonts/hurme/HurmeGeometricSans4-Regular.woff2', weight: 400 },
      { url: 'fonts/hurme/HurmeGeometricSans4-Bold.woff2', weight: 700 },
    ],
  },
  {
    family: 'Hurme Geometric Sans 3',
    fallback: 'Mulish, Arial, sans-serif',
    faces: [
      { url: 'fonts/hurme/HurmeGeometricSans3-Regular.woff2', weight: 400 },
      { url: 'fonts/hurme/HurmeGeometricSans4-Bold.woff2', weight: 700 },
    ],
  },
];

/** An image by its Content-ID (`cid:logo`); the element's width/height give its size. */
const img = (name: string) => `cid:${name}`;

/** `$flag.equalsIgnoreCase("true")` — how the production templates test their flags. */
const is = (flag: string, value = 'true') => `$${flag}.equalsIgnoreCase("${value}")`;
const vm = (code: string) => `<!--[vm ${code}]-->`;

/** Presets: the Nest text styles plus the plain card presets the demo uses. */
export const DEMO_PRESETS: Preset[] = [
  ...STARTER_TEXT_STYLES,
  { name: 'option-card', attrs: { padding: '0 0 24px', 'inner-background-color': NEST.tint, 'inner-border-radius': '8px' } },
  { name: 'benefit-card', attrs: { 'background-color': '#ffffff', 'border-radius': '8px', padding: '0 0 16px', 'inner-padding': '16px', gap: '16px' } },
];

/** Section-level linked component: edit it once, every email using it updates. */
export const DEMO_FOOTER = `<mj-section background-color="${NEST.footer}" padding="40px 0">
  <mj-column>
    <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="0 16px 16px">
      <mj-image src="${img('logo')}" width="40px" height="40px" padding="0" alt="Nest" />
      <mj-text mj-class="fs-20" padding="0">You’re saving with over <b>13 million members</b></mj-text>
    </mj-icon-card>
    <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="0 16px">
      <mj-image src="${img('search')}" width="40px" height="40px" padding="0" alt="" />
      <mj-text mj-class="fs-20" padding="0"><a href="https://www.nestpensions.org.uk/" style="color:#ffffff;font-weight:bold;text-decoration:underline;">See how your pension helps your future</a></mj-text>
    </mj-icon-card>
    <mj-text mj-class="fs-20-25" padding="32px 16px 8px">Follow us for pension tips</mj-text>
    <mj-social mode="horizontal" align="left" icon-size="32px" padding="0 16px 32px" icon-padding="0" inner-padding="0 24px 0 0">
      <mj-social-element name="facebook-noshare" src="${img('facebook')}" background-color="transparent" href="https://www.facebook.com/"></mj-social-element>
      <mj-social-element name="youtube-noshare" src="${img('youtube')}" background-color="transparent" href="https://www.youtube.com/"></mj-social-element>
      <mj-social-element name="linkedin-noshare" src="${img('linkedin')}" background-color="transparent" href="https://www.linkedin.com/"></mj-social-element>
      <mj-social-element name="instagram-noshare" src="${img('instagram')}" background-color="transparent" href="https://www.instagram.com/"></mj-social-element>
    </mj-social>
    <mah-row gap="20px" vertical-align="middle" align="center" padding="0 16px" inner-padding="24px 16px" background-color="#ffffff" border-radius="8px">
      <mj-column sizing="hug">
        <mj-image src="${img('defacto')}" width="80px" height="50px" padding="0" alt="Defaqto 5 star" />
      </mj-column>
      <mj-column sizing="hug">
        <mj-image src="${img('trustPilot')}" width="110px" height="50px" padding="0" alt="Trustpilot" />
      </mj-column>
    </mah-row>
  </mj-column>
</mj-section>
<mj-section background-color="${NEST.tint}" padding="40px 16px">
  <mj-column>
    <mj-text mj-class="fs-12" padding="0">This email is provided for information purposes and not to be used for any other purpose or construed as financial, investment or professional advice or recommendation by Nest. Any views expressed herein are based on information available at the time of publication. Data may be obtained from third party providers or from weblinks that are considered reliable sources, but these may not be error free and cannot be verified.<br /><br />Although Nest has taken reasonable precautions to ensure no viruses are present in this email, Nest cannot accept responsibility for any loss or damage sustained as a result of computer viruses and the recipient must ensure that any email (and attachments) are virus free. Nest does not warrant nor accept any responsibility for any loss caused as a result of any error, inaccuracy or incompleteness herein. You should consult with appropriate professional advisers in relation to your decisions on pensions, investment, tax and legal matters.<br /><br />Reproduction of all or any part of this document or use of the Nest trademarks and trade names is not allowed without the written permission of Nest. For information about how we process data and monitor communications please see our Privacy policy. © 2026 National Employment Savings Trust Corporation.</mj-text>
  </mj-column>
</mj-section>`;

/** An icon card row of the "Your pension details" list: icon, label, value. */
const detail = (icon: string, label: string, value: string) => `
        <mj-icon-card icon-position="left" gap="8px" vertical-align="middle" padding="6px 0">
          <mj-image src="${img(icon)}" width="60px" height="60px" padding="0" alt="" />
          <mj-text mj-class="fs-18" color="${NEST.navy}" padding="0">${label}</mj-text>
          <mj-text mj-class="fs-24" padding="0">${value}</mj-text>
        </mj-icon-card>`;

/** A white benefit card inside the light-blue "Why set up your online account?" box. */
const benefit = (icon: string, text: string) => `
        <mj-icon-card mj-class="benefit-card" icon-position="left" vertical-align="middle">
          <mj-image src="${img(icon)}" width="60px" height="60px" padding="0" alt="" />
          <mj-text mj-class="fs-18" padding="0">${text}</mj-text>
        </mj-icon-card>`;

/**
 * A grey option card: icon + title, then its (maybe conditional) description.
 * The column's padding is the space below; its inner background is the card.
 */
const option = (icon: string, title: string, body: string) => `
    <mj-section padding="0">
      <mj-column mj-class="option-card">
        <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="16px 24px 16px 16px">
          <mj-image src="${img(icon)}" width="60px" height="60px" padding="0" alt="" />
          <mj-text mj-class="fs-18" font-weight="bold" padding="0">${title}</mj-text>
        </mj-icon-card>${body}
      </mj-column>
    </mj-section>`;

const optionText = (text: string) => `
        <mj-text mj-class="fs-18" padding="0 16px 16px">${text}</mj-text>`;

/**
 * A key of the tax pie: a colored dot, then the (conditional) label and
 * amount; the amount lines up under the label.
 */
const legend = (color: string, padding: string, ...branches: [string, string][]) => `
            <mj-icon-card icon-position="left" gap="8px" vertical-align="top" padding="${padding}">
              <mah-dot width="18px" padding="3px 0 0" background-color="${color}"></mah-dot>${branches
                .map(
                  ([directive, text]) => `
              ${vm(directive)}
              <mj-text mj-class="fs-18" padding="0">${text}</mj-text>`,
                )
                .join('')}
              ${vm('#end')}
            </mj-icon-card>`;

/** A heading: the first text of the section it introduces (a section of its own costs ~1 KB). */
const heading = (text: string) => `
        <mj-text mj-class="fs-24">${text}</mj-text>`;

/**
 * Per-tier overrides, desktop-first: `attrs` on the element are Desktop
 * (inlined, what Outlook shows); these change Tablet and Mobile. Written the
 * way the editor saves them: a `mjr-` class on the element, values in the
 * responsive meta.
 */
const TIER_OVERRIDES: Record<string, { tablet?: Record<string, string>; mobile?: Record<string, string> }> = {
  'mjr-logo': { tablet: { width: '90px', height: '90px' }, mobile: { width: '72px', height: '72px' } },
  'mjr-logo-row': { tablet: { padding: '24px 16px 24px' }, mobile: { padding: '16px 8px 16px' } },
  // Outer gutter: 32px beside the email on Desktop, 8px below.
  'mjr-body': { tablet: { padding: '0 8px' } },
  // Hero: stacked and centered on Desktop (Outlook too), text | image below.
  'mjr-hero-row': { tablet: { layout: 'row' } },
  'mjr-hero-text': { tablet: { padding: '24px 16px', align: 'left' }, mobile: { padding: '16px 8px 16px 16px' } },
  'mjr-hero-img': {
    tablet: { width: '248px', height: 'auto', align: 'right', padding: '0 18px 0 0' },
    mobile: { width: '100%', 'max-width': '212px', padding: '0' },
  },
  // Full width on Mobile (the whole bar is the link).
  'mjr-cta-setup': { mobile: { width: '100%' } },
  'mjr-pie': { tablet: { width: '71px', height: '71px' } },
  'mjr-pw-logo': { tablet: { width: '170px', height: '54px' } },
};
const tiers = (token: keyof typeof TIER_OVERRIDES) => ` css-class="${token}"`;
const RESPONSIVE_META = JSON.stringify({ mode: 'desktop-first', breakpoints: { tablet: 768, desktop: 992 }, overrides: TIER_OVERRIDES });

/** Brand colors of the demo project (color fields offer them). */
export const DEMO_BRAND_COLORS = [NEST.navy, NEST.primary, NEST.body, NEST.link, NEST.pink, NEST.lightBlue, NEST.tint, NEST.footer, NEST.orange];

/** The email's default link style (Inbox → Links): inlined into every link. */
const LINK_STYLE = linkStyleCss({ color: NEST.link, bold: true, underline: true });
/** An email-safe list: the browser's bullets, predictable spacing. */
const UL = 'margin:0;padding:0 0 0 24px;';
const BOOKLET = `<a href="https://www.nestpensions.org.uk/taking-money-out">Taking your money out of nest</a>`;

export const DEMO_EMAIL = `## Nest retirement options: 6 weeks before the member's retirement date.
<mjml>
  <!--[vm #set($preheader = "Understand your retirement options")]-->
  <mj-head>
    <mj-title>Are you ready to start taking your money?</mj-title>
    <mj-preview>Understand your retirement options</mj-preview>
    <mj-attributes>
      <mj-all font-family="${ARIAL}" />
      <mj-section padding="0" />
      <mj-text padding="0 0 24px" color="${NEST.body}" />
      <mj-image padding="0" />
      <mj-button background-color="${NEST.primary}" color="#ffffff" border="2px solid ${NEST.primary}" border-radius="8px" font-size="16px" font-weight="bold" line-height="24px" inner-padding="10px 0" padding="0 0 24px" />
    </mj-attributes>
    <mj-style inline="inline">${LINK_STYLE}</mj-style>
    <mj-style>/* grapesjs-mjml:responsive ${RESPONSIVE_META} */</mj-style>
  </mj-head>
  <mj-body background-color="#ffffff" width="808px" padding="0 32px"${tiers('mjr-body')}>
    <mj-section padding="40px 24px 24px"${tiers('mjr-logo-row')}>
      <mj-column>
        <mj-image src="${img('logo')}" width="120px" height="120px" alt="Nest"${tiers('mjr-logo')} />
      </mj-column>
    </mj-section>
    <mj-section max-width="1280px" background-color="${NEST.pink}" border-radius="0px 0px 12px 12px" padding="0">
      <mj-column>
        <mah-row layout="stack" gap="0px"${tiers('mjr-hero-row')}>
          <mj-column vertical-align="middle">
            <mj-text mj-class="fs-32" align="center" padding="32px 24px 22px"${tiers('mjr-hero-text')}>Are you ready to start taking your money?</mj-text>
          </mj-column>
          <mj-column vertical-align="bottom">
            <mj-image src="${img('Banner')}" width="212px" height="200px" align="center" alt=""${tiers('mjr-hero-img')} />
          </mj-column>
        </mah-row>
      </mj-column>
    </mj-section>
    <mj-section padding="0">
      <mj-column>
        <mj-spacer height="40px" />
      </mj-column>
    </mj-section>
    ${vm(`#if(${is('ifMemRegistered')} && ${is('ifSavingsPotGreaterThanZero')})`)}
    <mj-section padding="0 0 24px">
      <mj-column>
        <mj-text mj-class="fs-24">Your pension details</mj-text>${detail('potValue', 'How much is in your pot:', '£${fundVal}* as of ${valuationDate}')}
        ${vm(`#if(${is('ifMemberInFad')})`)}${detail('Trackyouremployerpayin', 'Savings pot', '£${savingsPot}')}${detail('flexibleIncome', 'Flexible income pot', '£${flexibleIncomePot}')}${detail(
          'pieChart',
          'Usually up to 25% of your savings pot is tax-free:',
          '£${savingsPot25per}',
        )}
        ${vm(`#elseif(${is('ifMemberInFad', 'false')} && ${is('ifSavingsPotGreaterThanZero')})`)}${detail('flexibleIncome', 'Usually up to 25% of this is your tax-free allowance:', '£${fundVal25per}**')}
        ${vm('#end')}${detail('calendar', 'Your Nest retirement date is:', '${memIRD}')}${detail('FundInvested', 'Your money is invested in:', '${currentFundName}')}
      </mj-column>
    </mj-section>
    ${vm('#end')}
    <mj-section padding="0">
      <mj-column>
        <mj-text mj-class="fs-24">Hello \${addresseeFirstName},</mj-text>
        ${vm(`#if(${is('ifMemberInFad', 'FALSE')} && ${is('ifSavingsPotGreaterThanZero')})`)}
        <mj-text mj-class="fs-18">You have 6 weeks left until your Nest retirement date, when you’re due to start taking your money.</mj-text>
        <mj-text mj-class="fs-18">You need to:<ul style="${UL}"><li>decide how you want to take your money</li><li>tell us where your money should go</li></ul></mj-text>
        ${vm(`#elseif(${is('ifMemberInFad', 'FALSE')} && ${is('isFundVlZero', 'TRUE')})`)}
        <mj-text mj-class="fs-18">You have 6 weeks until your Nest retirement date. Although you don’t currently have any money in your pot, we still have to tell you about your retirement options.</mj-text>
        ${vm(`#elseif(${is('ifMemberInFad', 'TRUE')})`)}
        <mj-text mj-class="fs-18">You have 6 weeks left until your Nest retirement date. You’ve already flexibly accessed your pension, so you’ve probably already read about the different ways you can take your money out. Have you thought about what you’d like to do with the rest of your pot?</mj-text>
        ${vm('#end')}
      </mj-column>
    </mj-section>
    ${vm(`#if(${is('ifMemberInFad', 'FALSE')} && ${is('isFundVlZero', 'TRUE')})`)}
    <mj-section padding="0">
      <mj-column>${heading('Letting us know when you’ll retire')}
        <mj-text mj-class="fs-18">You can change your Nest retirement date if you need more time to save. To do this, setup your online account and choose any date you like as long as it’s before you’re 105.</mj-text>
      </mj-column>
    </mj-section>
    ${vm('#end')}
    ${vm(`#if(${is('ifMemberInFad', 'FALSE')} && ${is('ifSavingsPotGreaterThanZero')})`)}
    <mj-section padding="0">
      <mj-column>${heading('Want to leave your money where it is?')}
        <mj-text mj-class="fs-18">You can leave your money in your Nest pension pot until you need it. In fact, you can keep topping up your pot through work or personal contributions.</mj-text>
        ${vm(`#if(${is('condn1')})`)}
        <mj-text mj-class="fs-18">If you haven’t started taking your money by \${memIRD}, we’ll automatically move it to the Nest Post Retirement Date Fund. This a good option for people who plan to take all their money out soon. It takes less risk, meaning your money is better protected from falls, but it’s also less likely to grow.</mj-text>
        ${vm('#end')}
        ${vm(`#if(${is('memAgeLs104n6')})`)}
        ${vm(`#if(${is('condn2')} || ${is('condn3')})`)}
        <mj-text mj-class="fs-18">If you don’t let us know what you’d like to do with your retirement before your planned retirement date of \${memIRD}, we’ll assume you don’t want to take your money out. We’ll then move your retirement date to \${dateofMemBdaySPA}.</mj-text>
        ${vm(`#elseif(${is('condn4')} || ${is('condn5')} || ${is('condn6')})`)}
        <mj-text mj-class="fs-18">If you don’t let us know what you’d like to do with your retirement before your planned retirement date of \${memIRD}, we’ll assume you don’t want to take your money out. We’ll then move your retirement date to \${mem75BirthDate}.</mj-text>
        ${vm(`#elseif(${is('condn7')})`)}
        <mj-text mj-class="fs-18">If you don’t let us know what you’d like to do with your retirement before your planned retirement date of \${memIRD}, we’ll assume you don’t want to take your money out. We’ll then move your retirement date to \${mem105BirthDate}.</mj-text>
        ${vm(`#elseif(${is('condn8')})`)}
        <mj-text mj-class="fs-18">If you don’t let us know what you’d like to do with your retirement before your planned retirement date of \${memIRD}, we’ll assume you don’t want to take your money out. We’ll then automatically switch you to the Nest Guided Retirement Fund. This fund aims to give you a regular income throughout your retirement. You’ll be able to take out some money each month, but we’ll manage your savings to reduce the risk that your money runs out before you’re 85. Find out more about the fund at <a href="https://www.nestpensions.org.uk/retirement-options">nestpensions.org.uk/retirement-options</a>.</mj-text>
        ${vm('#end')}
        ${vm('#else')}
        <mj-text mj-class="fs-18">You’ll need to let us know about your retirement decision by your 105<sup>th</sup> birthday. If you don’t, you’ll lose all of the money in your retirement pot which is mentioned in the Nest Rules. This will mean you lose the right to any payment from Nest. Any money left in your pot will go into the fund that helps Nest run and make improvements for its members.</mj-text>
        ${vm('#end')}
        <mj-text mj-class="fs-18">If you won’t be taking your money within the next year, then let us know by <a href="https://www.nestpensions.org.uk/login">logging in and changing your Nest retirement date</a> so it matches your plans. This will put your pension in a fund that helps your money work harder, with the aim of giving you more to retire on. You can also switch to a different Nest fund.</mj-text>
      </mj-column>
    </mj-section>
    ${vm('#end')}
    ${vm(`#if(${is('ifSavingsPotGreaterThanZero')})`)}
    <mj-section padding="0">
      <mj-column>${heading('Want to start taking your money?')}
        ${vm(`#if(${is('ifMemRegistered', 'TRUE')})`)}
        <mj-text mj-class="fs-18">Log in to your online account to see the exact options that are available to you, as well as tools that help you work out how each option could affect your payments and tax, and how long your money could last for.</mj-text>
        ${vm('#else')}
        <mj-text mj-class="fs-18">The quickest and easiest way to set up your payments is through your online account. You can also see how much is in your pot and download a letter in your mailbox with all the details of your options and next steps.</mj-text>
        ${vm('#end')}
      </mj-column>
    </mj-section>
    ${vm(`#if(${is('ifMemRegistered', 'FALSE')})`)}
    <mj-section padding="0 0 24px">
      <mj-column background-color="${NEST.lightBlue}" border-radius="12px" padding="24px 16px">
        <mj-text mj-class="fs-24" padding="0 0 16px">Why set up your online account?</mj-text>${benefit('Trackyouremployerpayin', 'Choose how you’d like to take your money and set up your payments')}${benefit(
          'WhySetUpYourOnlineAccountImage5',
          'Bring all your pension pots together in one place',
        )}${benefit('Calculator', 'Work out how much you might get when you retire')}${benefit('WhySetUpYourOnlineAccountImage7', 'Tell us who should get your pot when you die')}
        <mj-text mj-class="fs-18" padding="0 0 24px">Make sure you have your National Insurance number handy when you start.</mj-text>
        <mj-button mj-class="cta" width="270px" padding="0" vml="true"${tiers('mjr-cta-setup')} href="https://www.nestpensions.org.uk/register">Set up your online account</mj-button>
      </mj-column>
    </mj-section>
    ${vm('#else')}
    <mj-section padding="0">
      <mj-column>
        <mj-button mj-class="cta" width="120px" inner-padding="12px 0" border="none" vml="true" href="https://www.nestpensions.org.uk/login">Log in now</mj-button>
      </mj-column>
    </mj-section>
    ${vm('#end')}
    ${vm('#end')}
    <mj-section padding="0">
      <mj-column>
        ${vm(`#if(${is('ifSavingsPotGreaterThanZero')})`)}${heading('A quick look at your options')}
        ${vm(`#elseif(${is('ifMemberInFad', 'false')} && ${is('ifSavingsPotGreaterThanZero', 'false')})`)}${heading('A quick overview')}
        ${vm('#end')}
        <mj-text mj-class="fs-18">We don’t pay your pension automatically, so you’ll need to pick one of the options to receive your money. You can choose your payments to start now or up to 6 months in the future.</mj-text>
        ${vm(`#if(${is('ifMemberInFad')} && ${is('ifSavingsPotGreaterThanZero')})`)}
        <mj-text mj-class="fs-18">There’s more detail in the ‘Taking your money out of Nest’ booklet which you can download at ${BOOKLET}</mj-text>
        ${vm(`#elseif(${is('ifMemberInFad', 'false')} && ${is('ifSavingsPotGreaterThanZero')})`)}
        ${vm(`#if(${is('potValLs5k')})`)}
        <mj-text mj-class="fs-18">Not all of these options are available to you, based on how much you’ve got in your Nest pension pot. You can unlock some of them by topping up your pot or transferring other pension pots into Nest.</mj-text>
        ${vm('#else')}
        <mj-text mj-class="fs-18">Not all of these options are available to you, based on how much you’ve got in your Nest pension pot.</mj-text>
        ${vm('#end')}
        <mj-text mj-class="fs-18">We don’t pay your pension automatically, so you’ll need to pick an option to receive your money. You can choose your payments to start now or up to 6 months in the future.</mj-text>
        <mj-text mj-class="fs-18">There’s more detail in the ‘Taking your money out of Nest’ booklet which you can download at ${BOOKLET}</mj-text>
        ${vm(`#elseif(${is('ifMemberInFad', 'false')} && ${is('ifSavingsPotGreaterThanZero', 'false')})`)}
        <mj-text mj-class="fs-18">Below are the retirement options available to you once you have funds in your pension pot. There’s more detail in the ‘Taking your money out of Nest’ booklet which you can download at ${BOOKLET}</mj-text>
        ${vm('#end')}
      </mj-column>
    </mj-section>
    ${vm(`#if((${is('ifMemberInFad')} && ${is('ifSavingsPotGreaterThanZero')}) || (${is('ifMemberInFad', 'false')} && (${is('potValLs5k')} || ${is('ifSavingsPotGreaterThanZero', 'false')})))`)}${option(
      'TakeSomeMoney',
      'Take some of your money',
      `
        ${vm(`#if(${is('ifMemberInFad')})`)}${optionText(
          'You can keep flexibly accessing your pension, whether you want your 25% tax-free lump sum, a regular income, one-off payments or a combination. Remember that for every £1 of tax-free cash you want, you’ll need to move an extra £3 to your flexible income pot, which will be taxed when you take it.',
        )}
        ${vm('#else')}${optionText(
          'If you have between £3,000 and £5,000 in your pot, you can take your pot in several lump sums. You’ll receive 25% of each payment tax free, with the remaining 75% of each payment subject to income tax. This is known as uncrystallised funds pension lump sums (UFPLS).',
        )}
        ${vm('#end')}`,
    )}
    ${vm('#end')}
    ${vm(`#if(${is('ifMemberInFad', 'false')})`)}${option(
      'flexiblePension',
      'Flexibly access your pension',
      `
        ${vm(`#if(${is('ifSavingsPotGreaterThanZero')})`)}${optionText(
          'If you have <b>more than £5,000</b> in your pot, you can withdraw your money in the way that suits you best. Once you’ve taken some or all of your tax-free allowance, you can take a regular income, one-off payments or a combination. This is known as flexible access drawdown.',
        )}
        ${vm('#else')}${optionText(
          'If you have <b>more than £5,000</b> in your pot, you can withdraw your money in the way that suits you best, whether you want your 25% tax-free lump sum, a regular income, one-off payments or a combination. This is known as flexible access drawdown.',
        )}
        ${vm('#end')}`,
    )}
    ${vm('#end')}${option(
      'TakeAllMoney',
      'Take all of your money',
      optionText('You can take your pension pot in one lump sum. Usually the first 25% of your pot is paid to you tax free. The remaining 75% is subject to income tax.'),
    )}${option(
      'guranteedIncome',
      'Get a guaranteed income',
      optionText('An annuity pays you an agreed income for the rest of your life or for a fixed period. We don’t offer annuities, but we can transfer your money to an annuity provider of your choice or to a pension scheme that does.'),
    )}
    ${vm(`#if(${is('ifMemberInFad', 'false')})`)}${option(
      'NGRF',
      'Nest Guided Retirement Fund',
      `
        ${vm(`#if(${is('ifSavingsPotGreaterThanZero')} && ${is('ifNGRF')})`)}${optionText(
          'As you’re in the Nest Guided Retirement Fund, you can take out money by logging in to your Nest online account. If you’d prefer to talk to someone, you can call us on 0300 020 0090.',
        )}
        ${vm('#else')}${optionText(
          'We’ll manage your pension savings for you, helping your money to last through retirement. You need to be between 60 and 70, and have more than £10,000 in your pot for this option.',
        )}
        ${vm('#end')}`,
    )}
    ${vm('#end')}${option(
      'transferMoney',
      'Transfer money out of Nest',
      optionText('Other providers may offer different features, charges, rates of payment and tax implications. You can transfer money to another provider if you wish. We won’t charge you for this, but your other provider might.'),
    )}
    <mj-section padding="0">
      <mj-column>
        <mj-text mj-class="fs-18" padding="0">You can see the full details for every option on our website.</mj-text>
        <mj-button mj-class="cta" width="220px" background-color="#ffffff" color="${NEST.navy}" inner-padding="12px 10px" padding="24px 0" vml="true" href="https://www.nestpensions.org.uk/retirement-options">Explore your options</mj-button>
        <mj-text mj-class="fs-18">If you’d rather save or print information to read later, download our ${BOOKLET} booklet.</mj-text>
      </mj-column>
    </mj-section>
    ${vm(`#if(${is('ifSavingsPotGreaterThanZero')})`)}
    <mj-section padding="0">
      <mj-column>${heading('Once you’ve decided')}
        <mj-text mj-class="fs-18">The quickest and easiest way to set up your payments is through your online account. You can choose your payments to start now or up to 6 months in the future.</mj-text>
      </mj-column>
    </mj-section>
    ${vm('#end')}
    <mj-section padding="0">
      <mj-column>${heading('What about tax?')}
        ${vm(`#if(${is('ifMemberInFad')})`)}
        <mj-text mj-class="fs-18">Whichever option you choose, you can usually take up to 25% of your savings pot as a tax-free lump sum – unless you’re transferring to another provider. The remaining 75% is subject to income tax.</mj-text>
        ${vm('#else')}
        <mj-text mj-class="fs-18">Whichever option you choose, you can usually take up to 25% of your Nest pension pot as a tax-free lump sum – unless you’re transferring to another provider. The remaining 75% is subject to income tax.</mj-text>
        ${vm('#end')}
      </mj-column>
    </mj-section>
    ${vm(`#if(${is('ifMemRegistered', 'TRUE')} && ${is('ifSavingsPotGreaterThanZero')})`)}
    <mj-section padding="0 0 24px">
      <mj-column>
        <mah-row gap="16px" vertical-align="top">
          <mj-column width="150px">
            <mj-icon-card icon-position="top" gap="10px" padding="0">
              <mj-image src="${img('pieChart')}" width="104px" height="104px" align="center" alt=""${tiers('mjr-pie')} />
              ${vm(`#if(${is('ifMemberInFad')})`)}
              <mj-text mj-class="fs-18" align="center" padding="0"><b>£\${savingsPot}</b><br />Savings pot total</mj-text>
              ${vm('#else')}
              <mj-text mj-class="fs-18" align="center" padding="0"><b>£\${fundVal}</b><br />Total</mj-text>
              ${vm('#end')}
            </mj-icon-card>
          </mj-column>
          <mj-column>
            ${legend(NEST.primary, '0 0 24px', [`#if(${is('ifMemberInFad')})`, 'Usually up to 25% of your savings pot is tax-free lump sum<br /><b>£${savingsPot25per}</b>'], ['#else', 'Usually up to 25% is tax-free lump sum<br /><b>£${fundVal25per}</b>'])}
            ${legend(NEST.orange, '0', [`#if(${is('ifMemberInFad')})`, '75% of your savings pot is subject to income tax<br /><b>£${savingsPot75per}</b>'], ['#else', '75% is subject to income tax<br /><b>£${fundVal75per}</b>'])}
          </mj-column>
        </mah-row>
      </mj-column>
    </mj-section>
    ${vm('#end')}
    <mj-section padding="0">
      <mj-column>
        <mj-text mj-class="fs-18">We’ll deduct the tax and pay it straight to HM Revenue and Customs (HMRC). However, you should check whether you’ve paid too much or too little based on your total income and personal tax allowance at <a href="https://www.gov.uk/estimate-income-tax">gov.uk/estimate-income-tax</a></mj-text>
      </mj-column>
    </mj-section>
    <mj-section padding="0">
      <mj-column>${heading('What are the risks?')}
        <mj-text mj-class="fs-18"><ul style="${UL}"><li style="margin-bottom:16px;">Like any investment, the total in your pension pot can go up or down depending on how the financial markets are performing.</li><li style="margin-bottom:16px;">If you’re taking a lot of money at once, it’s worth thinking about whether you’ll have to pay a higher rate of income tax than usual.</li><li>If you have any debt or receive means-tested benefits, then taking money out of your pension might impact these. For more information about this, speak to the <a href="https://www.citizensadvice.org.uk/">citizensadvice.org.uk</a> or to Pension Wise.</li></ul></mj-text>
      </mj-column>
    </mj-section>
    <mj-wrapper background-color="${NEST.tint}" border-radius="8px" padding="0">
      <mj-section padding="24px 16px 0">
        <mj-column>
          <mj-text mj-class="fs-24" padding="0 0 16px">Get help from independent experts</mj-text>
          <mj-text mj-class="fs-18">We recommend you book a free appointment with Pension Wise as early as possible. It’s an impartial service that offers guidance on pensions and tax, including the different ways you can take your money. We’ll ask you whether you’ve spoken to them when you’re setting up your payments.</mj-text>
          <mj-text mj-class="fs-18" padding="0">You can book a 60 minute phone appointment on the <a href="https://www.moneyhelper.org.uk/en/pensions-and-retirement/pension-wise/pension-wise-customers">Pension Wise website</a> or by calling <b>0800 138 3944</b>. If you have a question, you can also ask their pension specialists by webchat on their website.</mj-text>
        </mj-column>
      </mj-section>
      <mj-section padding="16px 16px 24px">
        <mj-column>
          <mj-image src="${img('PensionWiseLogo')}" width="200px" height="91px" align="left" alt="Pension Wise"${tiers('mjr-pw-logo')} />
        </mj-column>
      </mj-section>
      <mj-section padding="0 16px">
        <mj-column>
          <mj-text mj-class="fs-18">If you’re looking for personalised advice, talk to an independent, regulated financial adviser.</mj-text>
        </mj-column>
      </mj-section>
    </mj-wrapper>
    <mj-section padding="24px 0 0">
      <mj-column>
        ${vm(`#if(${is('ifMemRegistered', 'TRUE')} && ${is('ifSavingsPotGreaterThanZero', 'TRUE')})`)}
        <mj-text mj-class="fs-18">*This value isn’t guaranteed. It can go up and down based on fund performance</mj-text>
        ${vm('#end')}
        <mj-text mj-class="fs-18">** How we calculated your forecasts<br />All pension providers use the same assumption guidelines to estimate the amount you might get when you take your money out. This year, these assumptions changed. You can find out more at <a href="https://www.nestpensions.org.uk/smpi-assumptions">nestpensions.org.uk/smpi-assumptions</a><br /><br />The amount of retirement income you’ll receive depends on a lot of things, so you shouldn’t make decisions about your pension arrangements based only on this illustration. Future investment growth, inflation, interest rates and the cost and type of retirement income you buy at the time you retire can all affect how much you’ll actually get. These may all be different from the assumptions we’ve made here. The projected value of your pot may not include the final contribution paid before you take your money out of Nest. This is because of the assumptions we make about the timing of contributions. Different employers pay on different dates, so in some cases, the value shown in your statement may not include the very last payment.</mj-text>
      </mj-column>
    </mj-section>
    <mj-component ref="${DEMO_FOOTER_NAME}" />
  </mj-body>
</mjml>
`;

/** Values every scenario shares (Marketo hands flags over as strings). */
const member = {
  addresseeFirstName: 'Asha',
  fundVal: '48,250.00',
  valuationDate: '1 December 2026',
  fundVal25per: '12,062.50',
  fundVal75per: '36,187.50',
  savingsPot: '32,400.00',
  savingsPot25per: '8,100.00',
  savingsPot75per: '24,300.00',
  flexibleIncomePot: '15,850.00',
  memIRD: '21 January 2027',
  currentFundName: 'Nest 2027 Retirement Date Fund',
  dateofMemBdaySPA: '14 March 2028',
  mem75BirthDate: '14 March 2036',
  mem105BirthDate: '14 March 2066',
  ifMemRegistered: 'true',
  ifSavingsPotGreaterThanZero: 'true',
  ifMemberInFad: 'false',
  isFundVlZero: 'false',
  potValLs5k: 'false',
  ifNGRF: 'false',
  memAgeLs104n6: 'true',
  condn1: 'false',
  condn2: 'false',
  condn3: 'false',
  condn4: 'false',
  condn5: 'false',
  condn6: 'false',
  condn7: 'false',
  condn8: 'false',
};

const scenarios = {
  'Registered + FAD': { ...member, ifMemberInFad: 'true' },
  'Registered + Standard': { ...member, addresseeFirstName: 'Tom', condn1: 'true', condn2: 'true' },
  'Unregistered + Standard': { ...member, addresseeFirstName: 'Priya', ifMemRegistered: 'false', potValLs5k: 'true', condn4: 'true' },
  'Unregistered + Zero Pot': {
    ...member,
    addresseeFirstName: 'Sam',
    ifMemRegistered: 'false',
    ifSavingsPotGreaterThanZero: 'false',
    isFundVlZero: 'true',
    fundVal: '0.00',
    fundVal25per: '0.00',
    fundVal75per: '0.00',
  },
};

/** Sample data scenarios for Preview with data (`Welcome.data.json`). */
export const DEMO_DATA = `${JSON.stringify({ $active: 'Registered + FAD', $scenarios: scenarios }, null, 2)}\n`;
