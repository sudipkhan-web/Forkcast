import { deleteUser, signOut } from 'firebase/auth';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { clear } from 'idb-keyval';
import { auth, db } from '../firebase';
import { apiFetch } from '../utils/apiFetch';

/** Set just before the reload that follows a deletion; the sign-in screen shows it once. */
export const ACCOUNT_DELETED_NOTICE_KEY = 'account_deleted_notice';

/**
 * Deletes the signed-in user's data and account, clears this device and reloads to the
 * sign-in screen. Throws an Error with a user-friendly message if nothing more could be
 * done; calling it again is safe.
 */
export async function deleteMyAccount(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in again to delete your account.');

  // Pause this device's Firestore traffic so the open app can't save new data for the
  // account while the server is deleting it. The reload below drops anything still queued.
  await disableNetwork(db);
  let signInDeleted = false;
  try {
    const res = await apiFetch('/api/account/delete', { method: 'POST' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || "We couldn't delete your account. Please try again.");
    }
    signInDeleted = data.signInDeleted === true;
  } catch (err: any) {
    await enableNetwork(db);
    // Network and timeout errors carry browser wording, so replace it.
    const technical = err?.name === 'TypeError' || err?.name === 'TimeoutError' || err?.name === 'AbortError' || err?.code;
    throw technical ? new Error("We couldn't reach the server. Check your connection and try again.") : err;
  }

  if (!signInDeleted) {
    // The server lacks permission to remove sign-ins: the user can remove their own if they signed in recently.
    signInDeleted = await deleteUser(user).then(() => true, () => false);
  }

  // The account is gone, so nothing below may stop the user from being signed out.
  await signOut(auth).catch(() => {});
  try {
    localStorage.clear();
    await clear(); // cached recipe images
  } catch (err) {
    console.warn('[Account] Could not clear this device:', err);
  }
  try {
    sessionStorage.setItem(
      ACCOUNT_DELETED_NOTICE_KEY,
      signInDeleted
        ? 'Your account and your data have been deleted.'
        : "Your data has been deleted, but we couldn't remove your sign-in. Please email lytform.apps@gmail.com and we'll remove it.",
    );
  } catch { /* the notice is optional */ }
  window.location.replace('/');
}
