'use client';
import { useState } from 'react';
import { HubShell } from '@/components/hub/shell';
import { TEST_CRASH } from '@/lib/crash-reports/error';
import type { Fixture } from '@/lib/staging/fixtures';

async function post(body: object) {
  const r = await fetch('/api/staging', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw Error(data.error || 'Request failed.');
  return data;
}

export function ReviewPanel({ fixtures }: { fixtures: Fixture[] }) {
  const [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const run = async (key: string, body: object, then: string) => {
    setBusy(key);
    setError('');
    try {
      await post(body);
      window.location.href = then;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy('');
    }
  };
  const [crashed, setCrashed] = useState(false);
  function crash() {
    setCrashed(true);
    throw new Error(TEST_CRASH);
  }
  return (
    <HubShell active="staging" title="UI review">
      <section className="panel stack">
        <h2>Demo account</h2>
        <p className="muted">
          Staging only. Each table is reset to its named state when opened.
        </p>
        <p className="muted">
          Signs this browser in as QA Demo: friends, an incoming and outgoing
          request, a blocked player, a table invitation, game history and
          Storyteller feedback.
        </p>
        <button
          className="primary"
          disabled={!!busy}
          onClick={() => run('demo', { action: 'demo' }, '/friends')}
        >
          {busy === 'demo' ? 'Signing in…' : 'Sign in as the demo account'}
        </button>
      </section>
      <section className="panel stack">
        <h2>Tables</h2>
        <p className="hint">
          You join as the Storyteller of a Sandbox table. Use the Sandbox point
          of view switcher to see any seat. Use a browser that is not signed in
          as the admin account.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {fixtures.map((f) => (
          <div className="friend-row" key={f.id}>
            <div>
              <strong>{f.title}</strong>
              <p className="muted">
                {f.description} · <code>{f.code}</code>
              </p>
            </div>
            <div className="row-actions">
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() =>
                  run(f.id, { action: 'open', fixture: f.id }, '/table')
                }
              >
                {busy === f.id ? 'Loading…' : 'Open'}
              </button>
            </div>
          </div>
        ))}
      </section>
      <section className="panel stack">
        <h2>Crash reports</h2>
        <p className="muted">
          Throws an error nothing catches, to check that it arrives in Sentry
          with readable file names. The page keeps working.
        </p>
        <button className="secondary" onClick={crash}>
          Throw a test error
        </button>
        {crashed && (
          <output className="hint">
            Test error thrown. On staging it appears in Sentry within a minute.
          </output>
        )}
      </section>
    </HubShell>
  );
}
