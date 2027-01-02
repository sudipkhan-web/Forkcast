import { AsyncLocalStorage } from 'node:async_hooks';
import type { Response, NextFunction } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isOwner, type AuthedRequest } from './authMiddleware';
import { CAP_ENFORCED, FREE_TIER_MONTHLY_CAP_EUR, DAILY_CEILING_ENFORCED, DAILY_CEILING_EUR, geminiCallCostEur } from './aiCostConfig';
import { sendAlertEmail } from './feedbackServer';

/**
 * Server-side metering for the free-tier AI cap (see aiCostConfig.ts).
 *
 * Firestore (server only — clients have no rules for these collections, so they
 * can neither read nor write them):
 *   aiUsage/{uid}            { month: "2026-10", costEur: number, updatedAt }
 *   aiUsage/_global-YYYY-MM-DD  { costEur } server-wide spend for that UTC day
 *   pilotTesters/{email}     any document = that user is exempt (email lowercase;
 *                            only counts when the Firebase token says email_verified)
 *
 * If Firestore can't be reached (e.g. missing server credentials), the limits fall back to
 * totals kept in this server's memory, and the founder gets an email. Those totals restart
 * with the server, so they are weaker, but a metering fault never breaks the app for users.
 */

let db: Firestore | null = null;
export function firestore(): Firestore {
  if (!db) {
    const app = getApps()[0] ?? initializeApp({ projectId: firebaseConfig.projectId });
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  return db;
}

/** Tests only: swap in a fake Firestore. */
export function __setFirestoreForTests(fake: any) {
  db = fake;
}

/** Spend seen by this server instance: "uid|YYYY-MM" and "_global-YYYY-MM-DD" to euros. */
const memoryTotals = new Map<string, number>();
const inMemory = (key: string) => memoryTotals.get(key) ?? 0;
function addToMemory(key: string, eur: number) {
  memoryTotals.set(key, inMemory(key) + eur);
}

let lastFirestoreAlertDay = '';
function firestoreFailed(action: string, err: any) {
  console.error(`[USAGE] Could not ${action}; using this server's own totals:`, err?.message || err);
  const day = new Date().toISOString().slice(0, 10);
  if (lastFirestoreAlertDay === day) return;
  lastFirestoreAlertDay = day;
  void sendAlertEmail(
    '[Kondivore alert] AI usage limits are running in backup mode',
    `The server could not ${action} in Firestore, so the per-person and daily AI limits only count what this server has seen since it last started. Google's monthly spend cap still applies. Error: ${String(err?.message || err).slice(0, 300)}. You get at most one of these emails per day.`,
  );
}

interface UsageContext {
  uid: string;
  costEur: number;
}
const usageContext = new AsyncLocalStorage<UsageContext>();

/** Adds a cost to the current request's running total (no-op outside a metered request). */
export function addRequestCostEur(eur: number) {
  const ctx = usageContext.getStore();
  if (ctx && eur > 0) ctx.costEur += eur;
}

/** Records one Gemini call's token usage against the current request. */
export function recordGeminiUsage(model: string, usage: any) {
  if (!usage) return;
  const input = usage.promptTokenCount ?? 0;
  const output = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
  addRequestCostEur(geminiCallCostEur(model, input, output));
}

function currentMonth(d = new Date()) {
  return d.toISOString().slice(0, 7); // "YYYY-MM", UTC
}
function firstOfNextMonth(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

export interface UsageStatus {
  month: string;
  spentEur: number;
  capEur: number;
  exempt: boolean;
  locked: boolean;
  resetsOn: string;
}

export async function getUsageStatus(uid: string, email?: string | null, emailVerified = false): Promise<UsageStatus> {
  const month = currentMonth();
  const base = { month, capEur: FREE_TIER_MONTHLY_CAP_EUR, resetsOn: firstOfNextMonth() };
  const owner = isOwner({ email, emailVerified });
  const result = (recordedEur: number, exempt: boolean): UsageStatus => {
    const spentEur = Math.max(recordedEur, inMemory(`${uid}|${month}`));
    return { ...base, spentEur, exempt, locked: !exempt && spentEur >= FREE_TIER_MONTHLY_CAP_EUR };
  };
  try {
    const [pilotSnap, usageSnap] = await Promise.all([
      email && emailVerified ? firestore().collection('pilotTesters').doc(email.toLowerCase()).get() : Promise.resolve(null),
      firestore().collection('aiUsage').doc(uid).get(),
    ]);
    // With CAP_ENFORCED = false everyone is exempt; usage is still recorded.
    const exempt = !CAP_ENFORCED || owner || !!pilotSnap?.exists;
    const data = usageSnap.exists ? usageSnap.data()! : null;
    return result(data && data.month === month ? Number(data.costEur) || 0 : 0, exempt);
  } catch (err: any) {
    firestoreFailed('read usage', err);
    return result(0, !CAP_ENFORCED || owner);
  }
}

function globalDayDocId(d = new Date()) {
  return `_global-${d.toISOString().slice(0, 10)}`;
}

/** Users deleted since this server started: a request that finishes late must not recreate their record. */
const deletedUids = new Set<string>();
export function stopRecordingUsage(uid: string) {
  deletedUids.add(uid);
}

/** The owner's spend goes on their own record only, so testing never uses up everyone's daily ceiling. */
async function addUsage(uid: string, eur: number, owner: boolean) {
  const month = currentMonth();
  if (!owner) addToMemory(globalDayDocId(), eur);
  if (deletedUids.has(uid)) return;
  addToMemory(`${uid}|${month}`, eur);
  const ref = firestore().collection('aiUsage').doc(uid);
  const globalRef = firestore().collection('aiUsage').doc(globalDayDocId());
  await firestore().runTransaction(async (tx) => {
    const [snap, gSnap] = await Promise.all([tx.get(ref), tx.get(globalRef)]);
    const prev = snap.exists && snap.data()!.month === month ? Number(snap.data()!.costEur) || 0 : 0;
    const gPrev = gSnap.exists ? Number(gSnap.data()!.costEur) || 0 : 0;
    tx.set(ref, { month, costEur: prev + eur, updatedAt: new Date().toISOString() });
    if (!owner) tx.set(globalRef, { costEur: gPrev + eur, updatedAt: new Date().toISOString() });
  });
}

let lastCeilingAlertDay = '';

/** True if today's server-wide spend has reached the daily ceiling. */
async function dailyCeilingReached(): Promise<boolean> {
  if (!DAILY_CEILING_ENFORCED) return false;
  let recorded = 0;
  try {
    const snap = await firestore().collection('aiUsage').doc(globalDayDocId()).get();
    recorded = snap.exists ? Number(snap.data()!.costEur) || 0 : 0;
  } catch (err: any) {
    firestoreFailed('read the daily total', err);
  }
  const spent = Math.max(recorded, inMemory(globalDayDocId()));
  if (spent < DAILY_CEILING_EUR) return false;
  const day = new Date().toISOString().slice(0, 10);
  if (lastCeilingAlertDay !== day) {
    lastCeilingAlertDay = day;
    void sendAlertEmail(
      '[Kondivore alert] Daily AI ceiling reached',
      `Today's AI spend reached EUR ${spent.toFixed(2)} (ceiling EUR ${DAILY_CEILING_EUR}). AI features are paused for everyone except you until 00:00 UTC. If this is normal growth, raise DAILY_CEILING_EUR in aiCostConfig.ts; if not, look for many new accounts. You get at most one of these emails per day.`,
    );
  }
  return true;
}

/** Paths under /api that use no AI, so they are never blocked by the cap. */
const UNMETERED = new Set(['/usage', '/account/delete', '/feedback', '/client-error']);

/**
 * Express middleware for /api (after requireFirebaseUser): blocks free users who
 * are over this month's cap with HTTP 402, otherwise meters the request.
 */
export async function enforceFreeTierCap(req: AuthedRequest, res: Response, next: NextFunction) {
  if (UNMETERED.has(req.path) || req.path.startsWith('/digest') || !req.uid) return next();
  const uid = req.uid;
  const owner = isOwner(req);
  if (!owner && (await dailyCeilingReached())) {
    return res.status(503).json({ error: 'AI is resting until tomorrow. Please try again later.', code: 'daily_ceiling' });
  }
  const status = await getUsageStatus(uid, req.email, req.emailVerified);
  if (status.locked) {
    return res.status(402).json({
      error: "You've used this month's free AI allowance.",
      code: 'free_limit_reached',
      resetsOn: status.resetsOn,
    });
  }
  const ctx: UsageContext = { uid, costEur: 0 };
  res.on('finish', () => {
    if (ctx.costEur > 0) {
      addUsage(uid, ctx.costEur, owner).catch((err) => firestoreFailed('record usage', err));
    }
  });
  usageContext.run(ctx, () => next());
}
