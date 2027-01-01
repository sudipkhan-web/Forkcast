import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { CARD, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../styles/designTokens';
import { PRIVACY_POLICY_URL } from '../constants';
import { apiFetch } from '../utils/apiFetch';

type State = 'none' | 'pending' | 'active' | 'stopped' | 'declined';
interface Status { available: boolean; admin: boolean; addressSet: boolean; state: State; consentText: string }

async function call<T>(path: string, body?: object): Promise<T> {
  const res = await apiFetch(`/api/digest${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function useWeeklyEmail() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    // If the server can't answer, the feature simply isn't shown.
    call<Status>('').then(setStatus).catch(err => console.warn('[Weekly email]', err.message));
  }, []);
  const choose = async (path: '/subscribe' | '/stop' | '/decline') => {
    setBusy(true);
    setError('');
    try {
      const { state } = await call<{ state: State }>(path, {});
      setStatus(s => s && { ...s, state });
      return state;
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return { status, busy, error, choose };
}

const PrivacyLink = () => <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" className="text-[#FC5200] underline">Privacy Policy</a>;
const CHECK_INBOX = 'Check your inbox and tap Confirm. The emails start after that.';

/** Asked once, on the home screen. Nothing is switched on unless the person taps the button. */
export function WeeklyEmailPrompt() {
  const { status, busy, error, choose } = useWeeklyEmail();
  const [done, setDone] = useState(false);
  const [asked, setAsked] = useState(false);
  if (done || !status?.available || (status.state !== 'none' && !asked)) return null;

  return (
    <div className="fixed inset-0 max-w-md mx-auto z-[60] bg-black/60 flex items-end" role="dialog" aria-modal="true" aria-labelledby="weekly-email-title">
      <div className={`${CARD} w-full m-4 p-6 flex flex-col gap-4`}>
        <h2 id="weekly-email-title" className="text-xl font-display font-bold text-white flex items-center gap-2"><Mail className="w-5 h-5 text-[#FC5200]" /> A weekly email about your week?</h2>
        {asked ? (
          <>
            <p className="text-sm text-stone-300">{CHECK_INBOX}</p>
            <button onClick={() => setDone(true)} className={`${PRIMARY_BUTTON} py-3 text-sm`}>OK</button>
          </>
        ) : (
          <>
            <p className="text-sm text-stone-300">{status.consentText} <PrivacyLink /></p>
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
            <button disabled={busy} onClick={async () => { if (await choose('/subscribe')) setAsked(true); }} className={`${PRIMARY_BUTTON} py-3 text-sm disabled:opacity-60`}>Yes, send it to me</button>
            <button disabled={busy} onClick={async () => { await choose('/decline'); setDone(true); }} className={`${SECONDARY_BUTTON} py-3 text-sm disabled:opacity-60`}>No thanks</button>
          </>
        )}
      </div>
    </div>
  );
}

export function WeeklyEmailSettings() {
  const { status, busy, error, choose } = useWeeklyEmail();
  // Someone who signed up must always be able to stop, even if the feature is closed again.
  const signedUp = status?.state === 'active' || status?.state === 'pending';
  if (!status || (!status.available && !signedUp)) return null;

  return (
    <section className="pt-6 border-t border-stone-800 mt-8">
      <div className="flex items-center gap-2 mb-4">
        <Mail className="w-5 h-5 text-[#FC5200]" />
        <h2 className="text-sm font-display font-medium text-white uppercase tracking-wider">Weekly email</h2>
      </div>
      <div className={`${CARD} p-5 flex flex-col gap-4`}>
        <p className="text-sm text-stone-300">{status.consentText} <PrivacyLink /></p>
        {signedUp && <p role="status" className="text-sm font-medium text-white">{status.state === 'active' ? 'Your weekly email is on.' : CHECK_INBOX}</p>}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {status.state !== 'active' && status.available && (
          <button disabled={busy} onClick={() => choose('/subscribe')} className={`${PRIMARY_BUTTON} py-3 text-sm disabled:opacity-60`}>{status.state === 'pending' ? 'Send the confirmation again' : 'Turn on'}</button>
        )}
        {signedUp && <button disabled={busy} onClick={() => choose('/stop')} className={`${SECONDARY_BUTTON} py-3 text-sm disabled:opacity-60`}>Turn off</button>}
      </div>
      {status.admin && <AdminPanel addressSet={status.addressSet} />}
    </section>
  );
}

interface Batch { week: string; toSend: number; kinds: Record<'active' | 'quiet' | 'first', number>; skipped: Record<'alreadySent' | 'nothingToSay' | 'paused' | 'failed', number> }

/** Only the admin sees this, and the server checks it again on every call. */
function AdminPanel({ addressSet }: { addressSet: boolean }) {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMessage('');
    try { setMessage(await fn()); } catch (err: any) { setMessage(err.message); } finally { setBusy(false); }
  };
  const test = (kind: 'mine' | 'samples') => run(async () => {
    const { sent } = await call<{ sent: number }>('/admin/test', { kind });
    return sent ? `Sent ${sent} to your own inbox.` : 'There is nothing to say about your week, so no email was sent.';
  });
  const check = () => run(async () => { setBatch(await call<Batch>('/admin/batch')); return ''; });
  const send = () => run(async () => {
    const { sent, notSent } = await call<{ sent: number; notSent: number }>('/admin/batch', { week: batch!.week, toSend: batch!.toSend });
    setBatch(null);
    return `Sent ${sent}.${notSent ? ` ${notSent} not sent. Check again to retry.` : ''}`;
  });
  const button = `${SECONDARY_BUTTON} py-3 text-sm disabled:opacity-60`;

  return (
    <div className={`${CARD} p-5 mt-4 flex flex-col gap-3`}>
      <h3 className="text-sm font-bold text-white">Send the digest (only you see this)</h3>
      {!addressSet && <p className="text-sm text-amber-400">Add DIGEST_POSTAL_ADDRESS in Secrets before you send to anyone. Tests to yourself work without it.</p>}
      <button disabled={busy} onClick={() => test('samples')} className={button}>Email me the 3 samples</button>
      <button disabled={busy} onClick={() => test('mine')} className={button}>Email me my own digest</button>
      <button disabled={busy} onClick={check} className={button}>Check this week's batch</button>
      {batch && (
        <div className="text-sm text-stone-300 flex flex-col gap-3">
          <p>Week from {batch.week}: {batch.toSend} to send ({batch.kinds.active} active, {batch.kinds.quiet} quiet, {batch.kinds.first} first week). Skipped: {batch.skipped.alreadySent} already sent, {batch.skipped.nothingToSay} with nothing to say, {batch.skipped.paused} paused, {batch.skipped.failed} with an error.</p>
          {batch.toSend > 0 && <button disabled={busy || !addressSet} onClick={send} className={`${PRIMARY_BUTTON} py-3 disabled:opacity-60`}>Send to {batch.toSend} {batch.toSend === 1 ? 'person' : 'people'} now</button>}
        </div>
      )}
      {message && <p role="status" className="text-sm text-white">{message}</p>}
    </div>
  );
}
