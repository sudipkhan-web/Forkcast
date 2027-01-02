import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Verifying Firebase ID tokens only needs the project ID (Google's public
// signing keys are fetched automatically), so no service-account key is required.
if (!getApps().length) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

export interface AuthedRequest extends Request {
  uid?: string;
  email?: string | null;
  /** True only if Firebase has verified the email address (Google sign-in does; email sign-up does not yet). */
  emailVerified?: boolean;
}

/**
 * Rejects /api requests that don't carry a valid Firebase ID token.
 * Stops anyone who finds the app URL from using the AI endpoints (and the
 * Gemini bill) without signing in, and tells the server which user is calling.
 */
export async function requireFirebaseUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer (.+)$/);
  if (!match) {
    return res.status(401).json({ error: 'Please sign in to use this feature.' });
  }
  try {
    const decoded = await getAuth().verifyIdToken(match[1]);
    req.uid = decoded.uid;
    req.email = decoded.email || null;
    req.emailVerified = decoded.email_verified === true;
    next();
  } catch (err: any) {
    console.warn('[AUTH] Rejected API request:', err?.code || err?.message);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
}

/** The app's owner: the verified sign-in email in the DIGEST_ADMIN_EMAIL secret (never in this public repo). */
export function isOwner(req: Pick<AuthedRequest, 'email' | 'emailVerified'>): boolean {
  const owner = (process.env.DIGEST_ADMIN_EMAIL || '').trim().toLowerCase();
  return !!owner && req.emailVerified === true && req.email?.toLowerCase() === owner;
}
