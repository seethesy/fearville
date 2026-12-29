'use client';
import { useEffect, useState, type ReactNode } from 'react';

/** Reserve space immediately, but only announce and paint a slow read. */
export function Loading({
  children,
  className = '',
  announce = true,
}: {
  children: ReactNode;
  className?: string;
  announce?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className={`loading-view ${className}`}>
      {announce && (
        <output className="sr-only">{visible ? 'Loading' : ''}</output>
      )}
      <div
        aria-hidden="true"
        className="loading-shapes"
        style={{ visibility: visible ? 'visible' : 'hidden' }}
      >
        {children}
      </div>
    </div>
  );
}

export function Line({ width = '100%' }: { width?: string }) {
  return <span className="loading-fill loading-line" style={{ width }} />;
}
export function Portrait() {
  return <span className="loading-fill loading-portrait" />;
}
export function LoadingRow() {
  return (
    <div className="loading-row">
      <Portrait />
      <div>
        <Line width="65%" />
        <Line width="42%" />
      </div>
      <Line width="48px" />
    </div>
  );
}
export function LoadingCard({ children }: { children?: ReactNode }) {
  return (
    <div className="panel loading-card">
      {children ?? (
        <>
          <Line width="50%" />
          <Line />
          <Line width="80%" />
        </>
      )}
    </div>
  );
}
export function StatTile() {
  return (
    <div className="stat-tile">
      <Line width="55%" />
      <Line width="75%" />
    </div>
  );
}
export function LoadingList() {
  return (
    <Loading>
      <LoadingRow />
      <LoadingRow />
      <LoadingRow />
    </Loading>
  );
}
export function LoadingProfile() {
  return (
    <Loading>
      <div className="profile-head">
        <div className="profile-boat" />
        <LoadingCard>
          <Line width="60%" />
          <Line width="35%" />
        </LoadingCard>
        <div className="loading-figures">
          <StatTile />
          <StatTile />
          <StatTile />
        </div>
      </div>
    </Loading>
  );
}
export function LoadError({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div>
      <p className="error" role="alert">
        {message}
      </p>
      <button type="button" className="secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
