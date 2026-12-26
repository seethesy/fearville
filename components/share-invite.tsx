'use client';
import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { share } from '@/lib/native/bridge';

const MESSAGES = {
  shared: '',
  cancelled: '',
  copied: 'Invite link copied.',
  unavailable: 'Sharing isn’t available here. Share the code instead.',
} as const;

/** Opens the share sheet in the app shells and phone browsers; elsewhere the
    link is copied. Resolves with what to say of it, or ''. */
export async function shareInvite(code: string) {
  return MESSAGES[
    await share({
      title: 'Join my Fearville table',
      text: `Join my Fearville table with code ${code}.`,
      url: `${window.location.origin}/?join=${code}`,
    })
  ];
}

export function ShareInvite({ code }: { code: string }) {
  const [status, setStatus] = useState('');
  // Each answer rises in where it is shown, even the same one twice.
  const [answers, setAnswers] = useState(0);
  return (
    <p>
      <button
        className="secondary"
        onClick={async () => {
          setStatus(await shareInvite(code));
          setAnswers((n) => n + 1);
        }}
      >
        <Share2 size={16} aria-hidden /> Share invite link
      </button>
      {status && (
        <output className="muted">
          {' '}
          <span key={answers} className="tap-note">
            {status}
          </span>
        </output>
      )}
    </p>
  );
}
