'use client';
import { Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ActionLabel } from '@/components/action-label';
import { useRemoteSwitches } from '@/components/remote-switches';
import { shareInvite } from '@/components/share-invite';
import { scriptSigns, ShopSigns } from '@/components/shop-signs';
import {
  RatedSwitch,
  useRatedNeedsAi,
  WhereSwitch,
} from '@/components/this-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { publicEnabled } from '@/lib/flags/catalog';
import { plusScript } from '@/lib/game/types';
import { sessionAction } from '@/lib/session-client';
import { Stones } from './stones';

/**
 * Choose the script on its shop sign and how the table plays, and open it;
 * then its code, to share, and the way in. Closing it keeps the table, which the page then
 * shows under Rejoin.
 */
export function HostDialog({
  onClose,
  onEnter,
}: {
  /** `opened` is true once a table was made. */
  onClose: (opened: boolean) => void;
  onEnter: () => void;
}) {
  const switches = useRemoteSwitches();
  const enabled = (script: string) =>
    publicEnabled(switches, 'script.' + script);
  const signs = scriptSigns(enabled);
  const [picked, setPicked] = useState('');
  const script = signs.some(({ id }) => id === picked)
    ? picked
    : (signs[0]?.id ?? '');
  const onlineOpen = publicEnabled(switches, 'online');
  const [online, setOnline] = useState(false);
  const needsAi = useRatedNeedsAi();
  const [rated, setRated] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function open() {
    setBusy(true);
    setError('');
    try {
      // A sign stands for both versions; a table opens on the one that is on.
      const version = enabled(script) ? script : plusScript(script);
      setCode(
        (
          await sessionAction({
            action: 'create',
            script: version,
            online: online && onlineOpen,
            ranked: rated,
          })
        ).code,
      );
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose(!!code)}>
      <DialogContent className="host-dialog">
        {code ? (
          <OpenTable key="open" code={code} onEnter={onEnter} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Host a Table</DialogTitle>
            </DialogHeader>
            {signs.length ? (
              <>
                <ShopSigns
                  signs={signs}
                  value={script}
                  onChange={setPicked}
                  label="Script"
                  disabled={busy}
                />
                <div className="table-choices">
                  {onlineOpen && (
                    <WhereSwitch
                      online={online}
                      disabled={busy}
                      onChange={setOnline}
                    />
                  )}
                  <RatedSwitch
                    rated={rated && !needsAi}
                    needsAi={needsAi}
                    disabled={busy}
                    onChange={setRated}
                  />
                </div>
              </>
            ) : (
              <p className="muted">No script is open right now.</p>
            )}
            <button
              type="button"
              className={busy ? 'primary full action-pending' : 'primary full'}
              disabled={busy || !script}
              onClick={() => void open()}
            >
              <ActionLabel state={busy ? 'sending' : 'idle'} sending="Opening…">
                Open the table
              </ActionLabel>
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OpenTable({ code, onEnter }: { code: string; onEnter: () => void }) {
  const [shared, setShared] = useState('');
  // The button that opened the table is gone: go on from here.
  const goIn = useRef<HTMLButtonElement>(null);
  useEffect(() => goIn.current?.focus(), []);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Your table is open</DialogTitle>
        <DialogDescription>Players join with this code.</DialogDescription>
      </DialogHeader>
      <Stones code={code} />
      <p className="sr-only">Code {code.split('').join(' ')}</p>
      <div className="host-actions">
        <button
          type="button"
          className="secondary"
          onClick={async () => setShared(await shareInvite(code))}
        >
          <Link2 size={18} aria-hidden="true" />
          Share
        </button>
        <button
          ref={goIn}
          type="button"
          className="primary button-small"
          onClick={onEnter}
        >
          Go in
        </button>
      </div>
      <output className="muted">{shared}</output>
    </>
  );
}
