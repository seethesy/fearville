'use client';
import { FlaskConical, Globe, WandSparkles } from 'lucide-react';
import { UiText } from '@/components/ui-text';

/** The other ways to play: host, play online, practice. */
export function Squares({
  busy,
  onHost,
  onSandbox,
}: {
  busy: boolean;
  onHost: () => void;
  onSandbox: () => void;
}) {
  return (
    <div className="play-squares">
      <button
        type="button"
        className="notched"
        aria-haspopup="dialog"
        disabled={busy}
        onClick={onHost}
      >
        <WandSparkles aria-hidden="true" />
        <UiText id="home.create" />
      </button>
      <button type="button" className="notched is-off" disabled>
        <Globe aria-hidden="true" />
        Join Online
        <small>Not available yet</small>
      </button>
      <button
        type="button"
        className="notched"
        aria-haspopup="dialog"
        disabled={busy}
        onClick={onSandbox}
      >
        <FlaskConical aria-hidden="true" />
        <UiText id="home.sandbox" />
      </button>
    </div>
  );
}
