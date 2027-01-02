import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { __setFirestoreForTests, addRequestCostEur, enforceFreeTierCap } from '../src/services/aiUsage';
import { API_REQUESTS_PER_MINUTE, apiRateLimit } from '../src/services/rateLimit';
import { DAILY_CEILING_EUR, FREE_TIER_MONTHLY_CAP_EUR } from '../src/services/aiCostConfig';

delete process.env.App_Password; // never send a real alert from a test
delete process.env.APP_PASSWORD;
delete process.env.FEEDBACK_SMTP_PASS;
process.env.DIGEST_ADMIN_EMAIL = 'owner@example.com';

const MONTH = new Date().toISOString().slice(0, 7);
const TODAY = `aiUsage/_global-${new Date().toISOString().slice(0, 10)}`;

function fakeDb(docs: Record<string, any> = {}) {
  const snap = (path: string) => ({ exists: path in docs, data: () => docs[path] });
  const tx = { get: async (ref: any) => snap(ref.path), set: (ref: any, v: any) => { docs[ref.path] = v; } };
  __setFirestoreForTests({
    collection: (c: string) => ({ doc: (d: string) => ({ path: `${c}/${d}`, get: async () => snap(`${c}/${d}`) }) }),
    runTransaction: (fn: any) => fn(tx),
  });
  return docs;
}
const brokenDb = () => __setFirestoreForTests({ collection: () => { throw new Error('no rights'); } });

/** Sends one request that costs `eur` if let through. Returns the HTTP status, 200 when let through. */
async function call(user: { uid: string; email?: string; emailVerified?: boolean }, path = '/recipes/generate-recipes', eur = 0) {
  const res: any = new EventEmitter();
  let status = 200;
  res.status = (s: number) => { status = s; return res; };
  res.json = () => res;
  await enforceFreeTierCap({ path, ...user } as any, res, () => addRequestCostEur(eur));
  if (status === 200) res.emit('finish');
  await new Promise(r => setImmediate(r));
  return status;
}

// Spend also stays in memory for the whole run, so the tests share one day's total: keep amounts small until the last one.

test('a tester is let through until the monthly allowance is used, others are not affected', async () => {
  const docs = fakeDb({ 'aiUsage/a': { month: MONTH, costEur: FREE_TIER_MONTHLY_CAP_EUR - 0.1 } });
  assert.equal(await call({ uid: 'a' }, undefined, 0.2), 200);
  assert.ok(Math.abs(docs['aiUsage/a'].costEur - FREE_TIER_MONTHLY_CAP_EUR - 0.1) < 1e-9);
  assert.equal(await call({ uid: 'a' }), 402);
  assert.equal(await call({ uid: 'b' }), 200);
  for (const path of ['/usage', '/account/delete', '/feedback', '/client-error']) assert.equal(await call({ uid: 'a' }, path), 200);
});

test('last month does not count', async () => {
  fakeDb({ 'aiUsage/c': { month: '2020-01', costEur: 99 } });
  assert.equal(await call({ uid: 'c' }), 200);
});

test('the daily ceiling stops testers but not the owner, whose own use does not fill it', async () => {
  const docs = fakeDb({ [TODAY]: { costEur: DAILY_CEILING_EUR }, 'aiUsage/o': { month: MONTH, costEur: 50 } });
  assert.equal(await call({ uid: 'd' }), 503);
  assert.equal(await call({ uid: 'o', email: 'Owner@example.com', emailVerified: true }, undefined, 1), 200);
  assert.equal(docs[TODAY].costEur, DAILY_CEILING_EUR);
  assert.equal(docs['aiUsage/o'].costEur, 51);
  assert.equal(await call({ uid: 'x', email: 'owner@example.com', emailVerified: false }), 503);
});

test('people in pilotTesters skip the monthly allowance only', async () => {
  const docs = fakeDb({ 'pilotTesters/p@example.com': {}, 'aiUsage/p': { month: MONTH, costEur: 50 } });
  const p = { uid: 'p', email: 'p@example.com', emailVerified: true };
  assert.equal(await call(p), 200);
  docs[TODAY] = { costEur: DAILY_CEILING_EUR };
  assert.equal(await call(p), 503);
});

test('too many requests in a minute are refused', () => {
  const codes: number[] = [];
  const res: any = { set: () => {}, status: (s: number) => { codes.push(s); return res; }, json: () => {} };
  for (let i = 0; i <= API_REQUESTS_PER_MINUTE; i++) apiRateLimit({ uid: 'r' } as any, res, () => codes.push(200));
  assert.equal(codes.filter(c => c === 200).length, API_REQUESTS_PER_MINUTE);
  assert.equal(codes.at(-1), 429);
});

test('without Firestore the limits still work from memory, and the owner still gets through', async () => {
  brokenDb();
  assert.equal(await call({ uid: 'e' }, undefined, FREE_TIER_MONTHLY_CAP_EUR), 200);
  assert.equal(await call({ uid: 'e' }), 402);
  assert.equal(await call({ uid: 'f' }, undefined, DAILY_CEILING_EUR - FREE_TIER_MONTHLY_CAP_EUR), 200);
  assert.equal(await call({ uid: 'g' }), 503);
  assert.equal(await call({ uid: 'o', email: 'owner@example.com', emailVerified: true }), 200);
});
