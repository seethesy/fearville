'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { accountAction, useAccount } from '@/components/hub/account-context';
import { playSound } from '@/components/hub/sound';
import { TakeASeat } from '@/components/take-a-seat';
import { goFromHere, keepAddress } from '@/lib/page-change';
import {
  ask,
  previewTable,
  sessionAction,
  type SeatedTable,
  type TablePreview,
} from '@/lib/session-client';
import { CodeForm } from './code-form';
import { useGateWalk } from './gate-walk';
import { HostDialog } from './host-dialog';
import { SandboxDialog } from './sandbox-dialog';
import { SignInDialog } from './sign-in-dialog';
import { Squares } from './squares';
import { OtherTables, RejoinFrame } from './tables';
import { useSeated } from './use-seated';

/** The code an invite link carries, and what a failed sign-in left to say. */
function fromAddress() {
  const query = new URLSearchParams(window.location.search);
  const join = query.get('join')?.toUpperCase() ?? '';
  return {
    code: /^(?:[0-9]{6}|[A-Z]{6})$/.test(join) ? join : '',
    error: query.get('error') ?? '',
  };
}

/** Coming Back here shows the gate, not an invite link's popup again. The
    answer to a request may arrive with another page on screen. */
function spendLink() {
  if (window.location.pathname === '/') keepAddress('/');
}

type Popup = 'host' | 'sandbox' | { seat: TablePreview } | undefined;

/**
 * What stands under the gate: the way back to a table, the code field and the
 * three squares, with the popup each one opens. Every way into a table goes
 * through `enter`, which opens the gate while the request runs. A refusal
 * leaves it closed and shows beside the code field.
 *
 * It renders once the account is known, so only in a browser.
 */
export function Play({
  signIn,
  onSignIn,
}: {
  /** The sign-in popup, which the guest page's header opens too. */
  signIn: boolean;
  onSignIn: (open: boolean) => void;
}) {
  const { state, error: accountError } = useAccount();
  const signedIn = !!state?.account;
  const [address] = useState(fromAddress);
  const [code, setCode] = useState(address.code);
  const [error, setError] = useState(address.error);
  // The control that waits: 'code', 'table', or a saved seat's id.
  const [waiting, setWaiting] = useState('');
  const busy = !!waiting;
  const [popup, setPopup] = useState<Popup>();
  const { walkIn, shut, night } = useGateWalk();
  const onReturn = useCallback(() => {
    shut();
    setWaiting('');
    setPopup(undefined);
  }, [shut]);
  const { table, reload } = useSeated(onReturn);

  async function enter(request: () => Promise<unknown>, from = 'code') {
    const go = goFromHere();
    setPopup(undefined);
    setWaiting(from);
    setError('');
    try {
      await walkIn(request);
      spendLink();
      go('/table');
    } catch (e) {
      setError((e as Error).message);
      setWaiting('');
      void reload();
    }
  }

  async function lookUp(wanted: string) {
    setWaiting('code');
    setError('');
    let found: TablePreview;
    try {
      found = await previewTable(wanted);
    } catch (e) {
      setError((e as Error).message);
      setWaiting('');
      return;
    }
    // Someone who has a seat there goes straight back to it.
    if (found.seated) {
      await enter(async () => {
        await sessionAction({ action: 'join', code: wanted });
        playSound('seat.claim');
      });
      return;
    }
    setWaiting('');
    if (found.refusal) setError(found.refusal);
    else setPopup({ seat: found });
  }

  // An invite link opens its table's popup.
  const invited = useRef(false);
  useEffect(() => {
    if (!address.code || invited.current) return;
    invited.current = true;
    void lookUp(address.code);
  });

  const others = (state?.seats ?? []).filter(
    (seat) => seat.phase !== 'ended' && seat.code !== table?.code,
  );
  const needsAccount = (open: Popup) =>
    signedIn ? setPopup(open) : onSignIn(true);
  return (
    <>
      <div className="play">
        {table && (
          <RejoinFrame
            table={table}
            lit={code.length !== 6}
            busy={busy}
            pending={waiting === 'table'}
            onRejoin={() =>
              void enter(() => ask<SeatedTable>('/api/session'), 'table')
            }
          />
        )}
        <CodeForm
          code={code}
          onCode={(next) => {
            setCode(next);
            setError('');
          }}
          onJoin={() => void lookUp(code)}
          busy={busy}
          pending={waiting === 'code'}
          error={error || accountError}
        />
        <Squares
          busy={busy}
          onHost={() => needsAccount('host')}
          onSandbox={() => needsAccount('sandbox')}
        />
        {table !== undefined && (
          <OtherTables
            seats={others}
            title={table ? 'Your other tables' : 'Your tables'}
            busy={busy}
            pending={waiting}
            onResume={(seat) =>
              void enter(() => accountAction({ action: 'resume', seat }), seat)
            }
          />
        )}
      </div>
      {typeof popup === 'object' && (
        <TakeASeat
          code={popup.seat.code}
          table={popup.seat}
          enter={(takeSeat) => void enter(takeSeat)}
          onClose={() => {
            setPopup(undefined);
            spendLink();
          }}
        />
      )}
      {popup === 'host' && (
        <HostDialog
          onClose={(opened) => {
            setPopup(undefined);
            if (opened) void reload();
          }}
          onEnter={() => void enter(() => ask<SeatedTable>('/api/session'))}
        />
      )}
      {popup === 'sandbox' && (
        <SandboxDialog
          onClose={() => setPopup(undefined)}
          onOpenSandbox={() =>
            void enter(() => sessionAction({ action: 'createSandbox' }))
          }
        />
      )}
      {signIn && !signedIn && <SignInDialog onClose={() => onSignIn(false)} />}
      {night}
    </>
  );
}
