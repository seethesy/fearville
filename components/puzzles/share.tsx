'use client';
import { useRef, useState } from 'react';
import { Check, Copy, Mail, MessageCircle, Share2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useConfirmed } from '@/hooks/use-tap';
import { openShareSheet, type ShareContent } from '@/lib/native/bridge';
import { GAME_NAMES } from '@/lib/puzzles/games';
import { levelText, shareText } from '@/lib/puzzles/share-text';
import type { AttemptState, AttemptView } from '@/lib/puzzles/types';
import { addressOf, puzzleUrl } from './address';

/**
 * Shares an attempt's board: the share sheet where there is one, or else a
 * popup. The link is the board's own address, never the attempt's, so it opens
 * for anyone and names nobody. With a `result` the text says how it went.
 */
export function ShareButton({
  view,
  result,
  className = '',
}: {
  view: AttemptView;
  result?: AttemptState;
  className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // A second tap while the sheet is on its way must not open another.
  const opening = useRef(false);
  const [popup, setPopup] = useState<ShareContent | null>(null);
  const [open, setOpen] = useState(false);
  async function share() {
    if (opening.current) return;
    opening.current = true;
    const content = {
      title: `${GAME_NAMES[view.pattern]}, Level ${view.level}`,
      text: shareText(view, result),
      url: puzzleUrl(addressOf({ ...view, source: 'free' })).toString(),
    };
    try {
      if ((await openShareSheet(content)) !== 'unavailable') return;
      setPopup(content);
      setOpen(true);
    } finally {
      opening.current = false;
    }
  }
  return (
    <>
      <button
        type="button"
        ref={button}
        className={`secondary ${className}`}
        onClick={() => void share()}
      >
        <Share2 size={18} aria-hidden="true" /> Share
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="share-popup" finalFocus={button}>
          {popup && <ShareWays {...popup} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The popup's ways to send a link. */
function ShareWays({ title, text, url }: ShareContent) {
  const [copied, confirmCopied] = useConfirmed(3000);
  const [said, setSaid] = useState('');
  const [refused, setRefused] = useState(false);
  const message = encodeURIComponent(`${text}\n${url}`);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Share puzzle</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
      </DialogHeader>
      <div className="share-ways">
        <button
          type="button"
          className="primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setRefused(false);
              setSaid('Link copied');
              confirmCopied();
            } catch {
              setRefused(true);
            }
          }}
        >
          {copied ? (
            <Check size={20} aria-hidden="true" className="tap-copied" />
          ) : (
            <Copy size={20} aria-hidden="true" />
          )}
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        {refused && (
          <label className="field">
            <span role="alert">Your browser did not copy it. The link is:</span>
            <input
              type="text"
              readOnly
              value={url}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        )}
        {/* `?&` is what both iPhones and Android phones read a text after. */}
        <a className="secondary" href={`sms:?&body=${message}`}>
          <MessageCircle size={18} aria-hidden="true" /> Text message
        </a>
        <a
          className="secondary"
          href={`mailto:?subject=${encodeURIComponent(title)}&body=${message}`}
        >
          <Mail size={18} aria-hidden="true" /> Email
        </a>
      </div>
      <output className="sr-only">{said}</output>
    </>
  );
}
