import { randomBytes } from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { BRAND } from '../../brand';
import { normalizeMeal } from '../../utils/normalizeMeal';
import type { AuthedRequest } from '../authMiddleware';
import { firestore } from '../aiUsage';
import { sendUserEmail } from '../feedbackServer';
import { DIGEST_CONSENT_TEXT, DIGEST_CONSENT_VERSION, DIGEST_OPEN_TO_USERS, MAX_QUIET_WEEKS } from './digestConfig';
import { buildDigest, digestWeek, type Digest, type DigestInput } from './digestContent';
import { renderConfirmation, renderDigest, renderPage } from './digestTemplate';
import { SAMPLE_DIGESTS } from './digestSamples';

/**
 * Weekly digest: sign-up, double confirmation, stop links and the admin's weekly batch.
 *
 * Firestore, server only (no client rules, so browsers can neither read nor write it):
 *   digestSubscriptions/{uid}  the person's choice and the record of their consent
 */
type State = 'pending' | 'active' | 'stopped' | 'declined';
interface Subscription {
  email: string;
  state: State;
  consentVersion?: string;
  consentText?: string;
  requestedAt?: string;
  confirmedAt?: string;
  stoppedAt?: string;
  confirmToken?: string;
  stopToken?: string;
  mailDay?: string;
  mailCount?: number;
  lastSentWeek?: string;
  quietWeeks?: number;
}

const COLLECTION = 'digestSubscriptions';
const CONFIRM_DAYS = 7;
const MAX_CONFIRMATIONS_PER_DAY = 3;
/** Keeps a batch well inside one web request and Gmail's daily limit of 500. */
const MAX_BATCH = 100;

const subs = () => firestore().collection(COLLECTION);
const newToken = () => randomBytes(32).toString('base64url');
const address = () => (process.env.DIGEST_POSTAL_ADDRESS || '').trim();
const addressOrNote = () => address() || '[postal address not set yet]';

export function isDigestAdmin(req: Pick<AuthedRequest, 'email' | 'emailVerified'>): boolean {
  const admin = (process.env.DIGEST_ADMIN_EMAIL || '').trim().toLowerCase();
  return !!admin && req.emailVerified === true && req.email?.toLowerCase() === admin;
}
const isAvailable = (req: AuthedRequest) => isDigestAdmin(req) || (DIGEST_OPEN_TO_USERS && !!address());

// --- Building one person's digest -------------------------------------------------------------

async function loadInput(uid: string): Promise<DigestInput | null> {
  const ref = firestore().collection('users').doc(uid);
  const names = ['household', 'groups', 'inventory', 'favorites', 'plannedMeals', 'pantryLogs', 'trainingLog'] as const;
  const [user, ...snaps] = await Promise.all([ref.get(), ...names.map(n => ref.collection(n).get())]);
  if (!user.exists || !user.data()!.healthConsentAt) return null;
  const rows = (i: number) => snaps[i].docs.map(d => d.data() as any);
  return {
    household: rows(0), groups: rows(1), inventory: rows(2), favorites: rows(3).map(m => normalizeMeal(m)),
    plannedMeals: rows(4), pantryLogs: rows(5),
    trainingLogs: snaps[6].docs.map(d => ({ date: d.id, dayType: d.data().dayType, trainingFeeling: d.data().trainingFeeling })),
    selectedGroupId: user.data()!.selectedGroupId ?? 'g1',
  };
}

async function digestFor(uid: string, now: Date): Promise<Digest | null> {
  const input = await loadInput(uid);
  return input && buildDigest(input, now);
}

const stopUrl = (token: string) => `${BRAND.url}/digest/stop?token=${token}`;

function sendDigest(to: string, digest: Digest, stopToken: string, subjectPrefix = '') {
  const stop = stopUrl(stopToken);
  const mail = renderDigest(digest, { stop }, addressOrNote());
  return sendUserEmail({
    to, ...mail, subject: subjectPrefix + mail.subject,
    headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });
}

// --- The person's own choice ------------------------------------------------------------------

async function getStatus(req: AuthedRequest, res: Response) {
  const snap = await subs().doc(req.uid!).get();
  const admin = isDigestAdmin(req);
  res.json({
    available: isAvailable(req),
    admin,
    addressSet: !admin || !!address(),
    state: snap.exists ? (snap.data() as Subscription).state : 'none',
    consentText: DIGEST_CONSENT_TEXT,
  });
}

async function subscribe(req: AuthedRequest, res: Response) {
  if (!isAvailable(req) || !req.email) return res.status(403).json({ error: "The weekly email isn't available yet." });
  if (req.body?.consentVersion && req.body.consentVersion !== DIGEST_CONSENT_VERSION) {
    return res.status(409).json({ error: 'The text changed. Please reload the app and try again.' });
  }
  const email = req.email;
  const today = new Date().toISOString().slice(0, 10);
  const ref = subs().doc(req.uid!);
  const token = newToken();
  const outcome = await firestore().runTransaction(async tx => {
    const old = (await tx.get(ref)).data() as Subscription | undefined;
    if (old?.state === 'active' && old.email === email) return 'active';
    const count = old?.mailDay === today ? old.mailCount || 0 : 0;
    if (count >= MAX_CONFIRMATIONS_PER_DAY) return 'limit';
    tx.set(ref, {
      email, state: 'pending', confirmToken: token, requestedAt: new Date().toISOString(),
      consentVersion: DIGEST_CONSENT_VERSION, consentText: DIGEST_CONSENT_TEXT, mailDay: today, mailCount: count + 1,
    } satisfies Subscription, { merge: true });
    return 'pending';
  });
  if (outcome === 'limit') return res.status(429).json({ error: "We've sent a few confirmation emails today. Check your inbox and spam, or try again tomorrow." });
  if (outcome === 'pending') {
    const mail = renderConfirmation(`${BRAND.url}/digest/confirm?token=${token}`, addressOrNote());
    if (!(await sendUserEmail({ to: email, ...mail }))) return res.status(502).json({ error: "We couldn't send the confirmation email. Please try again later." });
  }
  res.json({ state: outcome });
}

const stopFields = () => ({ state: 'stopped' as State, stoppedAt: new Date().toISOString(), confirmToken: FieldValue.delete() });

async function stop(req: AuthedRequest, res: Response) {
  const ref = subs().doc(req.uid!);
  if ((await ref.get()).exists) await ref.update(stopFields());
  res.json({ state: 'stopped' });
}

/** "No thanks": only stored so the question is not asked again. */
async function decline(req: AuthedRequest, res: Response) {
  const ref = subs().doc(req.uid!);
  if (!(await ref.get()).exists) await ref.set({ email: '', state: 'declined' });
  res.json({ state: 'declined' });
}

// --- Links in the emails (no sign-in) ---------------------------------------------------------

const tokenFrom = (v: unknown) => (typeof v === 'string' && /^[\w-]{43}$/.test(v) ? v : '');

async function confirmByToken(token: string): Promise<boolean> {
  const found = token && (await subs().where('confirmToken', '==', token).limit(1).get()).docs[0];
  if (!found) return false;
  return firestore().runTransaction(async tx => {
    const sub = (await tx.get(found.ref)).data() as Subscription | undefined;
    if (!sub || sub.confirmToken !== token || sub.state !== 'pending') return false;
    if (Date.now() - Date.parse(sub.requestedAt || '') > CONFIRM_DAYS * 86_400_000) return false;
    tx.update(found.ref, { state: 'active', confirmedAt: new Date().toISOString(), confirmToken: FieldValue.delete(), stopToken: newToken(), quietWeeks: 0 });
    return true;
  });
}

async function stopByToken(token: string): Promise<boolean> {
  const found = token && (await subs().where('stopToken', '==', token).limit(1).get()).docs[0];
  if (!found) return false;
  await found.ref.update(stopFields());
  return true;
}

// --- Admin: test and weekly batch -------------------------------------------------------------

interface BatchItem { uid: string; sub: Subscription; digest: Digest }

async function prepareBatch(now: Date) {
  const week = digestWeek(now);
  const active = await subs().where('state', '==', 'active').get();
  const items: BatchItem[] = [];
  const skipped = { alreadySent: 0, nothingToSay: 0, paused: 0, failed: 0 };
  for (const doc of active.docs) {
    const sub = doc.data() as Subscription;
    if (sub.lastSentWeek === week) { skipped.alreadySent++; continue; }
    try {
      const digest = await digestFor(doc.id, now);
      if (!digest) skipped.nothingToSay++;
      else if (digest.kind === 'quiet' && (sub.quietWeeks || 0) >= MAX_QUIET_WEEKS) skipped.paused++;
      else items.push({ uid: doc.id, sub, digest });
    } catch (err: any) {
      // One broken record must not stop everyone else's email.
      console.error(`[DIGEST] Could not build the digest of ${doc.id}:`, err?.message || err);
      skipped.failed++;
    }
  }
  return { week, items, skipped };
}

/** Marks the week as sent before sending, so a double tap or a crash can never email someone twice. */
async function claimAndSend({ uid, digest }: BatchItem, week: string): Promise<boolean> {
  const ref = subs().doc(uid);
  const before = await firestore().runTransaction(async tx => {
    const sub = (await tx.get(ref)).data() as Subscription | undefined;
    // Read again: the person may have stopped it since the batch was prepared.
    if (!sub || sub.state !== 'active' || sub.lastSentWeek === week || !sub.stopToken) return null;
    tx.update(ref, { lastSentWeek: week, quietWeeks: digest.kind === 'quiet' ? (sub.quietWeeks || 0) + 1 : 0 });
    return sub;
  });
  if (!before) return false;
  if (await sendDigest(before.email, digest, before.stopToken!)) return true;
  await ref.update({ lastSentWeek: before.lastSentWeek ?? FieldValue.delete(), quietWeeks: before.quietWeeks ?? 0 }).catch(() => {});
  return false;
}

async function batchPreview(_req: Request, res: Response) {
  const { week, items, skipped } = await prepareBatch(new Date());
  const count = (kind: Digest['kind']) => items.filter(i => i.digest.kind === kind).length;
  res.json({ week, toSend: items.length, kinds: { active: count('active'), quiet: count('quiet'), first: count('first') }, skipped });
}

let sending = false;
async function batchSend(req: Request, res: Response) {
  if (!address()) return res.status(409).json({ error: 'Set DIGEST_POSTAL_ADDRESS first. The law requires the postal address in every issue.' });
  if (sending) return res.status(409).json({ error: 'A batch is already being sent.' });
  sending = true;
  try {
    const { week, items } = await prepareBatch(new Date());
    // The approval covers what was shown, nothing more.
    if (req.body?.week !== week || req.body?.toSend !== items.length) {
      return res.status(409).json({ error: 'The list changed since you checked it. Please check again.' });
    }
    let sent = 0;
    for (const item of items.slice(0, MAX_BATCH)) if (await claimAndSend(item, week)) sent++;
    res.json({ sent, notSent: items.length - sent });
  } finally {
    sending = false;
  }
}

async function sendTest(req: AuthedRequest, res: Response) {
  // Uses the admin's real stop link if they signed up; otherwise the link simply says it is not valid.
  const stopToken = ((await subs().doc(req.uid!).get()).data() as Subscription | undefined)?.stopToken || 'test';
  if (req.body?.kind === 'samples') {
    let sent = 0;
    for (const d of SAMPLE_DIGESTS) if (await sendDigest(req.email!, d, stopToken, '[Sample] ')) sent++;
    return sent === SAMPLE_DIGESTS.length ? res.json({ sent }) : res.status(502).json({ error: 'Some samples could not be sent.' });
  }
  const digest = await digestFor(req.uid!, new Date());
  if (!digest) return res.json({ sent: 0 });
  if (!(await sendDigest(req.email!, digest, stopToken, '[Test] '))) return res.status(502).json({ error: 'The test could not be sent.' });
  res.json({ sent: 1 });
}

// --- Routes -----------------------------------------------------------------------------------

type Handler = (req: any, res: Response) => Promise<unknown>;
const safe = (fn: Handler) => (req: Request, res: Response) =>
  fn(req, res).catch((err: any) => {
    console.error('[DIGEST]', req.path, err?.message || err);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

/** Call after requireFirebaseUser is set on /api, and before the catch-all page route. */
export function registerDigestRoutes(app: Express) {
  const adminOnly = (req: AuthedRequest, res: Response, next: NextFunction) =>
    isDigestAdmin(req) ? next() : res.status(403).json({ error: 'Not allowed.' });
  app.get('/api/digest', safe(getStatus));
  app.post('/api/digest/subscribe', safe(subscribe));
  app.post('/api/digest/stop', safe(stop));
  app.post('/api/digest/decline', safe(decline));
  app.post('/api/digest/admin/test', adminOnly, safe(sendTest));
  app.get('/api/digest/admin/batch', adminOnly, safe(batchPreview));
  app.post('/api/digest/admin/batch', adminOnly, safe(batchSend));

  app.use('/digest', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    next();
  });
  // Mail scanners open links on their own, so opening this page must not count as confirming.
  app.get('/digest/confirm', (req, res) => {
    res.send(renderPage('Confirm your weekly email', 'One email a week about your cooking and training. You can stop it any time.', { action: '/digest/confirm', token: tokenFrom(req.query.token), label: 'Confirm' }));
  });
  app.post('/digest/confirm', safe(async (req, res) => {
    const ok = await confirmByToken(tokenFrom(req.body?.token));
    res.status(ok ? 200 : 410).send(ok
      ? renderPage("You're signed up", 'Your weekly email is on. You can stop it from any email or in your profile.')
      : renderPage('This link no longer works', `It was already used or is older than ${CONFIRM_DAYS} days. You can ask for a new one in your profile.`));
  }));
  // One click for the person: the page sends the form by itself, with the button as a fallback.
  app.get('/digest/stop', (req, res) => {
    res.send(renderPage('Stop the weekly email', 'One moment.', { action: '/digest/stop', token: tokenFrom(req.query.token), label: 'Stop the emails', auto: true }));
  });
  // Mail apps with their own "Unsubscribe" button post here with the token in the address.
  app.post('/digest/stop', safe(async (req, res) => {
    const ok = await stopByToken(tokenFrom(req.body?.token) || tokenFrom(req.query.token));
    res.status(ok ? 200 : 410).send(ok
      ? renderPage('Weekly email stopped', "You won't get it again. You can turn it back on in your profile.")
      : renderPage('This link no longer works', 'You can turn the weekly email off in your profile, or write to lytform.apps@gmail.com.'));
  }));
}
