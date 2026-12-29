/**
 * The example email on Studio's empty page: small,
 * indented like hand-written HTML, with something for every tool and
 * Fix characters setting to change, and template code that
 * must come out exactly as written.
 *
 *   Fix characters   "quotes", it's, 1-5, " - ", "...", &nbsp&pound; (broken),
 *                    Questions?Reply (missing space), Zoë, café, ¼, ✨, Українська,
 *                    a line break inside a paragraph
 *   No lone last word  the <h1>
 *   Inline CSS       .copy, .card, .btn… rules (media query and :hover stay)
 *   Remove unused CSS  .legacy-banner, .promo-old, #unused-id, a plain comment
 *   Remove section markers  HEADER_LOGO, around the first row
 *   Minify           indentation, the empty Outlook conditional
 *   Kept as written  #set, ## comment, #if/#else/#end, $!firstName, ${lead.Id},
 *                    {{lead.First Name}}, a #set inside an HTML comment
 */
export const EXAMPLE_NAME = 'example-email.html';

export const EXAMPLE_EMAIL = `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>Your order is on its way</title>
    <!--[if mso]>
      <xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml>
    <![endif]-->
    <style>
      /* Base styles */
      body { margin: 0; padding: 0; background-color: #f4efe6; }
      .wrap { width: 100%; max-width: 600px; margin: 0 auto; }
      .bar { padding: 28px 32px 20px; font-family: Georgia, 'Times New Roman', serif; font-size: 22px; line-height: 28px; color: #1f3d36; text-align: center; }
      .hero { background-color: #1f3d36; border-radius: 12px 12px 0 0; padding: 40px 32px 36px; text-align: center; }
      .hero-title { font-family: Georgia, 'Times New Roman', serif; font-size: 34px; line-height: 42px; font-weight: normal; color: #ffffff; margin: 0 0 12px; }
      .hero-copy { font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 24px; color: #cfe0d8; margin: 0 0 24px; }
      .card { background-color: #ffffff; border-radius: 0 0 12px 12px; padding: 32px; }
      .copy { font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 24px; color: #3b4a52; margin: 0 0 16px; }
      .fine { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 20px; color: #5a6761; text-align: center; padding: 24px 32px; }
      .btn { background-color: #f2b84b; border-radius: 24px; padding: 13px 28px; font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 20px; font-weight: bold; }
      .btn a { text-decoration: none; }
      .legacy-banner { border: 2px dashed #ff0000; padding: 8px; }
      .promo-old { color: #ff00ff; text-transform: uppercase; }
      #unused-id { display: none; }
      a:hover { text-decoration: underline; }
      @media (max-width: 600px) {
        .card { padding: 24px 20px !important; }
        .hero-title { font-size: 28px !important; line-height: 36px !important; }
      }
    </style>
  </head>
  <body>
    <!-- Preheader: the line inboxes show after the subject -->
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">Freshly roasted, and with you by Friday...&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    #set($firstName = $!lead.FirstName)
    ## Velocity comment: greets by name, or "there" when we don't know it
    <!-- #set($utm = "utm_source=email&utm_campaign=order-sent") -->
    <table role="presentation" class="wrap" align="center" width="600" cellpadding="0" cellspacing="0" border="0">
      <!--@@SEC:HEADER_LOGO:START@@-->
      <tr>
        <td class="bar">Little Wren Coffee</td>
      </tr>
      <!--@@SEC:HEADER_LOGO:END@@-->
      <tr>
        <td class="hero">
          <h1 class="hero-title">Your coffee is on its way</h1>
          <p class="hero-copy">Roasted this morning, with you in 1-5 days.</p>
          <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td class="btn"><a style="color: #1f3d36;" href="https://example.com/orders?id=\${lead.Id}&amp;$utm">Track your parcel</a></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td class="card">
          <p class="copy">
            #if($firstName != "")
              Hi $firstName,
            #else
              Hi there,
            #end
          </p>
          <p class="copy">Your beans left the roastery today - they're best from day four... We've added a "brew card" so you don't have to guess.</p>
          <p class="copy">You saved &nbsp&pound;4.20 and get ¼ off the next bag ✨ Questions?Reply to this email.</p>
          <p class="copy" style="margin: 0;">Zoë and everyone at the café</p>
        </td>
      </tr>
      <tr>
        <td class="fine">Riverside House, 12 Example Street
          London EC1A 1AA<br>
          <a href="https://example.com/language?lang=uk" style="color: #5a6761;">Українська</a> &middot;
          <a href="https://example.com/stop?name={{lead.First Name:default=friend}}" style="color: #5a6761;">Unsubscribe</a></td>
      </tr>
    </table>
    <!--[if mso]><![endif]-->
  </body>
</html>
`;

/** Its test data: a name, and none. */
export const EXAMPLE_DATA = `<cases>
  <case name="Asha">
    <lead>
      <FirstName>Asha</FirstName>
      <Id>1042</Id>
    </lead>
  </case>
  <case name="No name">
    <lead>
      <FirstName></FirstName>
      <Id>1043</Id>
    </lead>
  </case>
</cases>
`;
