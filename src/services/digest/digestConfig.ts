import { BRAND } from '../../brand';

/**
 * Weekly email digest (Alpha). Rules and sources: "Kondivore weekly digest (Alpha) plan".
 *
 * Nothing is sent on a timer. The admin sends each week's batch from Profile > Weekly email.
 *
 * Settings (AI Studio > Secrets), never in this public repo:
 *   DIGEST_ADMIN_EMAIL     sign-in email of the person who may test and send, also exempt from AI limits (must be verified)
 *   DIGEST_POSTAL_ADDRESS  Lytform LLC's full postal address. Austrian media law requires it in every
 *                          issue, so batches are refused until it is set.
 *   App_Password           already set: the Gmail account that sends
 */

/**
 * Whether everyone is offered the digest. Keep false until the privacy policy describes it:
 * consent given before that would not be informed. The admin can always try it.
 */
export const DIGEST_OPEN_TO_USERS = false;

/** Change the version whenever the text changes: it is stored with each person's consent. */
export const DIGEST_CONSENT_VERSION = '2027-01-01';
export const DIGEST_CONSENT_TEXT =
  `Send me a weekly email about my cooking and training week, with ideas for what to cook next. ` +
  `${BRAND.name} uses my training days, meals, pantry and food profile (diets, excluded foods and health conditions) to write it. I can stop any time.`;

/** After this many quiet weeks in a row the digest pauses until the person uses the app again. */
export const MAX_QUIET_WEEKS = 3;

export const DIGEST_TIME_ZONE = 'Europe/Vienna';
