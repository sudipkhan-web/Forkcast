import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { CARD, SECONDARY_BUTTON } from '../styles/designTokens';
import { BRAND } from '../brand';
import { deleteMyAccount } from '../services/accountDeletion';

interface DeleteAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Confirm step for Profile > Delete account. On success the app reloads to the sign-in screen. */
export function DeleteAccountModal({ isOpen, onClose }: DeleteAccountModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const close = () => {
    if (deleting) return;
    setError('');
    onClose();
  };

  const confirm = async () => {
    setDeleting(true);
    setError('');
    try {
      await deleteMyAccount();
    } catch (err: any) {
      setError(err?.message || "We couldn't delete your account. Please try again.");
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={close}>
      <div
        className={`${CARD} w-full max-w-sm p-6`}
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
      >
        <h2 id="delete-account-title" className="text-lg font-display font-bold text-white flex items-center gap-2 mb-3">
          <Trash2 className="w-5 h-5 text-red-500" />
          Delete your account?
        </h2>
        <p className="text-sm text-stone-300 mb-3">
          This permanently deletes your {BRAND.name} account: your profile, household, pantry, shopping list, meal plan,
          favorites, training history and feedback. It can't be undone.
        </p>
        <p className="text-xs text-stone-500 mb-5">
          Recipes the app created for you stay in the shared recipe library, with nothing linking them to you.
        </p>

        {error && <p role="alert" className="text-sm text-red-400 mb-4">{error}</p>}

        <div className="space-y-2">
          <button
            onClick={confirm}
            disabled={deleting}
            className="w-full py-3.5 rounded-2xl text-sm font-semibold bg-red-600 text-white hover:bg-red-500 transition-all active:scale-[0.98] disabled:opacity-60"
          >
            {deleting ? 'Deleting…' : 'Delete everything'}
          </button>
          <button onClick={close} disabled={deleting} className={`${SECONDARY_BUTTON} w-full py-3.5 text-sm disabled:opacity-60`}>
            Keep my account
          </button>
        </div>
      </div>
    </div>
  );
}
