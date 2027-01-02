/**
 * Shared command IDs and event names across the app.
 *
 * Leaf module (zero imports from features or UI) so pages, menus, router and
 * commands can coordinate without circular dependencies.
 */

// Full-screen pages & overlays
export const cmdStudio = 'mah-studio';
export const evStudio = 'mah:studio';

export const cmdPngFixer = 'mah-png-fixer';
export const evPngFixer = 'mah:png-fixer';
export const cmdShareReview = 'mah-share-review';
export const cmdReviews = 'mah-reviews';
export const cmdForensics = 'mah-forensics';
export const evForensics = 'mah:forensics';
export const cmdFinalTouch = 'mah-final-touch';
export const evFinalTouch = 'mah:final-touch';
/** Emails gone through with an agent (review/, src/reviewPage). */
export const cmdReviewPage = 'mah-review-page';
export const evReviewPage = 'mah:review-page';

export const cmdReleases = 'mah-releases';
export const evReleases = 'mah:releases';

export const cmdSendPanel = 'mjml-send-panel';
export const evSendPanel = 'mjml:send-panel';

export const cmdSettings = 'mah-settings';
export const evSettings = 'mah:settings';

export const cmdCompatGuide = 'mjml-compat-guide';
export const evCompatGuide = 'compat:guide';

/** The email with its test data and nothing around it (run/stop). */
export const cmdPreview = 'mah-preview';
/** The Classes tab; `{ name }`: on that class. */
export const cmdClasses = 'mah-classes';
/** Preview on (true) or back to the canvas (false). */
export const evPreview = 'mah:preview';

// Code view dock
export const cmdCodeDock = 'mjml-code-dock';
export const evCodeDock = 'mjml:code-dock';
/** Code over the whole page (true) or the canvas (false). */
export const evCodeMode = 'mjml:code-mode';
/** The code has edits that aren't applied, or has none any more, or their errors changed (unappliedCode). */
export const evCodeEdits = 'mjml:code-edits';

// Export & compile commands
export const cmdGetSource = 'mah-source';
export const cmdGetHtml = 'mah-html';
export const cmdExportEml = 'mjml-export-eml';
/** Downloads the email once for each case of its test data (`{ names }`: only these), as .eml files. */
export const cmdExportCases = 'mjml-export-eml-cases';
/** Asks for an XML data file and makes its records the email's test cases. */
export const cmdImportCases = 'mah-import-cases';
/** Pick an element on the canvas for the Inspector (again: stop picking). */
export const cmdInspectPick = 'mah-inspect-pick';
export const cmdExportMenu = 'mjml-export-menu';

// Device & viewport commands
export const cmdDeviceDesktop = 'set-device-desktop';
export const cmdDeviceTablet = 'set-device-tablet';
export const cmdDeviceMobile = 'set-device-mobile';
export const cmdDeviceCustom = 'set-device-custom';

// Client preview commands & events
export const cmdClientPreview = 'mjml-client-preview';
export const evClientPreview = 'mjml:client-preview';
export const evClientFindings = 'mjml:client-preview:findings';
