/**
 * The demo email: a realistic account update that uses what mahMail can do,
 * so a new project shows it off instead of starting blank.
 *
 * - Velocity: `#set` before `<mjml>`, `#if`/`#else` and `#foreach` around
 *   sections and table rows, `$refs` in text and attributes
 * - Marketo tokens with defaults (`{{lead.First Name:default=there}}`)
 * - Sample data with two scenarios (Preview with data)
 * - Text styles (heading-1…small, button) and a plain preset (`card`)
 * - Icon cards, navbar header, two-column cards, table, social, divider
 * - A linked component for the footer
 */
import type { Preset } from '../library/context';
import { STARTER_TEXT_STYLES } from './starterStyles';

export const DEMO_FOOTER_NAME = 'Demo footer';

const NAVY = '#28465f';
const MUTED = '#5b6b7b';

/** A plain (non-text) preset: the white rounded card the demo's columns use. */
export const DEMO_PRESETS: Preset[] = [
  ...STARTER_TEXT_STYLES,
  { name: 'card', attrs: { 'background-color': '#ffffff', 'border-radius': '12px', padding: '16px 8px' } },
];

/** Section-level linked component: edit it once, every email using it updates. */
export const DEMO_FOOTER = `<mj-section padding="24px 24px 8px">
  <mj-column>
    <mj-social mode="horizontal" icon-size="24px" padding="0 0 12px">
      <mj-social-element name="linkedin" href="https://www.linkedin.com/"></mj-social-element>
      <mj-social-element name="x" href="https://x.com/"></mj-social-element>
      <mj-social-element name="instagram" href="https://www.instagram.com/"></mj-social-element>
    </mj-social>
    <mj-text mj-class="small" align="center" color="${MUTED}">Northbeam Ltd · 1 Harbour Street · London</mj-text>
    <mj-text mj-class="small" align="center" color="${MUTED}"><a href="{{system.viewAsWebpageLink}}" style="color:${MUTED};">View in browser</a> · <a href="{{system.unsubscribeLink}}" style="color:${MUTED};">Unsubscribe</a></mj-text>
  </mj-column>
</mj-section>`;

export const DEMO_EMAIL = `## Who's reading: "there" when the first name is empty.
<mjml>
  <!--[vm #if("$!lead.FirstName" == "")]-->
  <!--[vm #set($name = "there")]-->
  <!--[vm #else]-->
  <!--[vm #set($name = $lead.FirstName)]-->
  <!--[vm #end]-->
  <mj-head>
    <mj-title>Your October update</mj-title>
    <mj-preview>Hi \${name}, your picks, orders and what's new this month.</mj-preview>
    <mj-attributes>
      <mj-all font-family="Mulish, Arial, Helvetica, sans-serif" />
      <mj-text padding="6px 16px" />
      <mj-button background-color="${NAVY}" color="#ffffff" border-radius="8px" inner-padding="12px 22px" padding="12px 16px" />
    </mj-attributes>
  </mj-head>
  <mj-body background-color="#eef1f4" width="600px">
    <mj-section background-color="#ffffff" padding="12px 8px">
      <mj-column width="40%" vertical-align="middle">
        <mj-text mj-class="heading-3" padding="8px 16px">Northbeam</mj-text>
      </mj-column>
      <mj-column width="60%" vertical-align="middle">
        <mj-navbar align="right">
          <mj-navbar-link href="https://example.com/account" color="${NAVY}" font-size="13px" padding="8px 10px">Account</mj-navbar-link>
          <mj-navbar-link href="https://example.com/orders" color="${NAVY}" font-size="13px" padding="8px 10px">Orders</mj-navbar-link>
          <mj-navbar-link href="https://example.com/help" color="${NAVY}" font-size="13px" padding="8px 10px">Help</mj-navbar-link>
        </mj-navbar>
      </mj-column>
    </mj-section>
    <mj-section background-color="${NAVY}" padding="40px 16px">
      <mj-column>
        <mj-text mj-class="heading-1" color="#ffffff" align="center">Hi \${name}, your October update is here</mj-text>
        <mj-text mj-class="body" color="#dbe6ef" align="center">New picks chosen for you, your latest orders, and three things we've made better this month.</mj-text>
        <mj-button mj-class="button" background-color="#ffffff" color="${NAVY}" href="https://example.com/account?id=$!lead.Id">Open my account</mj-button>
      </mj-column>
    </mj-section>
    <!--[vm #if($lead.Tier == "Gold")]-->
    <mj-section background-color="#fff4d6" padding="10px 16px">
      <mj-column>
        <mj-text mj-class="small" align="center" color="#7a5a00">★ Gold member: free express delivery on every order this month.</mj-text>
      </mj-column>
    </mj-section>
    <!--[vm #else]-->
    <mj-section background-color="#e6f0f7" padding="10px 16px">
      <mj-column>
        <mj-text mj-class="small" align="center" color="${NAVY}">Go Gold for free express delivery. <a href="https://example.com/gold" style="color:${NAVY};font-weight:bold;">See how</a></mj-text>
      </mj-column>
    </mj-section>
    <!--[vm #end]-->
    <mj-section background-color="#ffffff" padding="24px 8px 8px">
      <mj-column>
        <mj-text mj-class="heading-2">What's new</mj-text>
        <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="10px 16px">
          <mj-image src="https://placehold.co/120x120/3b82f6/ffffff/png?text=Fast" width="48px" padding="0" alt="" />
          <mj-text mj-class="heading-3" padding="0">Faster checkout</mj-text>
          <mj-text mj-class="body" padding="2px 0 0">Saved cards and one-tap pay on every device.</mj-text>
        </mj-icon-card>
        <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="10px 16px">
          <mj-image src="https://placehold.co/120x120/10b981/ffffff/png?text=Safe" width="48px" padding="0" alt="" />
          <mj-text mj-class="heading-3" padding="0">Safer sign-in</mj-text>
          <mj-text mj-class="body" padding="2px 0 0">Passkeys instead of passwords, if you want them.</mj-text>
        </mj-icon-card>
        <mj-icon-card icon-position="left" gap="16px" vertical-align="middle" padding="10px 16px 20px">
          <mj-image src="https://placehold.co/120x120/f59e0b/ffffff/png?text=24%2F7" width="48px" padding="0" alt="" />
          <mj-text mj-class="heading-3" padding="0">Help, day and night</mj-text>
          <mj-text mj-class="body" padding="2px 0 0">Chat with a real person, any time.</mj-text>
        </mj-icon-card>
      </mj-column>
    </mj-section>
    <mj-section padding="24px 8px 0">
      <mj-column>
        <mj-text mj-class="heading-2">Picked for you</mj-text>
      </mj-column>
    </mj-section>
    <!--[vm #foreach($item in $recommendations)]-->
    <mj-section padding="8px 16px">
      <mj-column mj-class="card" width="38%" vertical-align="middle">
        <mj-image src="$item.image" alt="$item.name" border-radius="8px" padding="0 8px" />
      </mj-column>
      <mj-column mj-class="card" width="62%" vertical-align="middle">
        <mj-text mj-class="heading-3">$item.name</mj-text>
        <mj-text mj-class="body">$item.description</mj-text>
        <mj-button mj-class="button" href="$item.url" align="left">$item.price · Shop now</mj-button>
      </mj-column>
    </mj-section>
    <!--[vm #end]-->
    <!--[vm #if($orders.size() > 0)]-->
    <mj-section background-color="#ffffff" padding="24px 8px 16px">
      <mj-column>
        <mj-text mj-class="heading-2">Your recent orders</mj-text>
        <mj-table mj-class="body" padding="8px 16px" cellpadding="8">
          <tr style="border-bottom:1px solid #d8dee4;text-align:left;color:${MUTED};font-size:13px;">
            <th>Order</th>
            <th>Date</th>
            <th style="text-align:right;">Total</th>
          </tr>
          <!--[vm #foreach($order in $orders)]-->
          <tr style="border-bottom:1px solid #eef1f4;">
            <td>$order.number</td>
            <td>$order.date</td>
            <td style="text-align:right;">$order.total</td>
          </tr>
          <!--[vm #end]-->
        </mj-table>
      </mj-column>
    </mj-section>
    <!--[vm #end]-->
    <mj-section background-color="#ffffff" padding="0 8px 24px">
      <mj-column>
        <mj-divider border-color="#d8dee4" border-width="1px" padding="8px 16px 16px" />
        <mj-text mj-class="body">P.S. {{lead.First Name:default=there}}, just reply to this email: a real person reads every one.</mj-text>
      </mj-column>
    </mj-section>
    <mj-component ref="${DEMO_FOOTER_NAME}" />
  </mj-body>
</mjml>
`;

const goldMember = {
  lead: { Id: '1001', FirstName: 'Asha', LastName: 'Patel', Email: 'asha@example.com', Tier: 'Gold' },
  recommendations: [
    {
      name: 'Trail runner',
      description: 'Light, grippy and waterproof.',
      price: '£89',
      image: 'https://placehold.co/400x300/28465f/ffffff/png?text=Trail+runner',
      url: 'https://example.com/p/trail-runner',
    },
    {
      name: 'Everyday backpack',
      description: '20 litres, laptop sleeve, lifetime repairs.',
      price: '£65',
      image: 'https://placehold.co/400x300/3d6a8c/ffffff/png?text=Backpack',
      url: 'https://example.com/p/backpack',
    },
  ],
  orders: [
    { number: 'NB-20417', date: '12 Oct', total: '£154.00' },
    { number: 'NB-19980', date: '28 Sep', total: '£39.50' },
  ],
};

const newSubscriber = {
  lead: { Id: '1002', FirstName: '', LastName: '', Email: 'new@example.com', Tier: 'Standard' },
  recommendations: [goldMember.recommendations[1]],
  orders: [],
};

/** Sample data scenarios for Preview with data (`Welcome.data.json`). */
export const DEMO_DATA = `${JSON.stringify({ $active: 'Gold member', $scenarios: { 'Gold member': goldMember, 'New subscriber': newSubscriber } }, null, 2)}\n`;
