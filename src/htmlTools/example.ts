/**
 * The example email on the Email checker's and Minify's empty page: small,
 * indented like hand-written HTML, with something for every tool and
 * Fix characters setting to change, and Velocity and Marketo code that
 * must come out exactly as written.
 *
 *   Fix characters   "quotes", it's, 1-5, " - ", "...", &nbsp&pound; (broken),
 *                    Questions?Reply (missing space), Zoë, café, ¼, ✨, Привет,
 *                    a line break inside a paragraph
 *   No lone last word  the <h1>
 *   Inline CSS       .copy, .card, .btn rules (media query and :hover stay)
 *   Remove unused CSS  .legacy-banner, .promo-old, #unused-id, a plain comment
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
    <title>Your spring statement is ready</title>
    <!--[if mso]>
      <xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml>
    <![endif]-->
    <style>
      /* Base styles */
      body { margin: 0; padding: 0; background-color: #f4f1ea; }
      .wrap { width: 100%; max-width: 600px; margin: 0 auto; }
      .card { background-color: #ffffff; border-radius: 8px; padding: 32px; }
      .hero-title { font-family: Arial, Helvetica, sans-serif; font-size: 28px; line-height: 36px; font-weight: bold; color: #1f2a30; margin: 0 0 16px; }
      .copy { font-family: Arial, Helvetica, sans-serif; font-size: 16px; line-height: 24px; color: #3b4a52; margin: 0 0 16px; }
      .btn { display: inline-block; background-color: #2f7fae; color: #ffffff !important; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-family: Arial, Helvetica, sans-serif; font-weight: bold; }
      .legacy-banner { border: 2px dashed #ff0000; padding: 8px; }
      .promo-old { color: #ff00ff; text-transform: uppercase; }
      #unused-id { display: none; }
      a:hover { text-decoration: underline; }
      @media (max-width: 600px) {
        .card { padding: 20px !important; }
        .hero-title { font-size: 24px !important; line-height: 30px !important; }
      }
    </style>
  </head>
  <body>
    <!-- Preheader: the line inboxes show after the subject -->
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">See how your pot grew this spring...&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
    #set($firstName = $!lead.FirstName)
    ## Velocity comment: greets by name, or "there" when we don't know it
    <!-- #set($utm = "utm_source=email&utm_campaign=spring-statement") -->
    <table role="presentation" class="wrap" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td class="card">
          <h1 class="hero-title">Your spring statement is ready to read</h1>
          <p class="copy">
            #if($firstName != "")
              Hi $firstName,
            #else
              Hi there,
            #end
          </p>
          <p class="copy">Your pot grew between 1-5 April - here's what that means for you... We've added a "quick view" so you don't have to dig.</p>
          <p class="copy">Contributions this year: &nbsp&pound;1,240 and counting. Questions?Reply to this email.</p>
          <p class="copy">Hello {{lead.First Name:default=friend}} &middot; Zoë's café tip: ¼ off ✨ Привет!</p>
          <p class="copy">Riverside House, 12 Example Street
            London EC1A 1AA</p>
          <a class="btn" href="https://example.com/statement?id=\${lead.Id}&amp;$utm">View your statement</a>
        </td>
      </tr>
    </table>
    <!--[if mso]><![endif]-->
  </body>
</html>
`;
