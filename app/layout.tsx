import type { Metadata, Viewport } from 'next';
import './globals.css';
import './hub.css';
import './styles/shell.css';
import './styles/scenes.css';
import './styles/table-top.css';
import './styles/oracle.css';
import './styles/table-marks.css';
import './styles/overlays.css';
import './styles/gate.css';
import './styles/signpost.css';
import './styles/account.css';
import './styles/name-plate.css';
import './styles/campfire.css';
import './styles/history.css';
import './rite.css';
import './admin.css';
import './styles/ai-games.css';
import './styles/puzzles.css';
import './styles/souls.css';
import './styles/seal.css';
import './styles/spell.css';
import './styles/table-puzzle.css';
import './styles/puzzle-conceded.css';
import './styles/puzzle-sharing.css';
import './styles/puzzle-stars.css';
import './styles/puzzle-room.css';
import './styles/leaderboard.css';
import './styles/bubble-picker.css';
import './styles/players.css';
import './styles/setup.css';
import './styles/role-button.css';
import './styles/storyteller.css';
import './styles/seats.css';
import './styles/ending.css';
import './styles/messages.css';
import './styles/message-card.css';
import './styles/lobby.css';
import './styles/this-table.css';
import './styles/role-card.css';
import './styles/night.css';
import './styles/day.css';
import './styles/notes.css';
import './styles/appearance.css';
import './styles/recap.css';
import './styles/teller-night.css';
import './styles/teller-day.css';
import './styles/online.css';
import './styles/voice.css';
import './styles/motion.css';
import { TextProvider } from '@/components/ui-text';
import { AccountBoundary } from '@/components/admin/boundary';
import { AccountProvider } from '@/components/hub/account-context';
import { Soundtrack } from '@/components/hub/soundtrack';
import { TutorialProvider } from '@/components/tutorials/provider';
import { NativeShell } from '@/components/native-shell';
import { MaintenanceBanner } from '@/components/remote-switches';
import { CrashReports } from '@/components/crash-reports';
import { CRASH_CONFIG_META } from '@/lib/crash-reports/config';
import { currentEnvironment, pageCrashConfig } from '@/lib/runtime/environment';
import { PageChanges } from '@/components/page-changes';
import { ShortNotice } from '@/components/short-notice';
import { OpeningMotion } from '@/components/opening-motion';
import { FIRST_PAINT_SCRIPT } from '@/lib/first-paint';
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};
const baseMetadata: Metadata = {
  title: 'Fearville',
  icons: { icon: '/fearville-icon.png', apple: '/fearville-icon.png' },
  description:
    'An in-person Horrors of Fearville companion for Storytellers and players.',
};
export function generateMetadata(): Metadata {
  return {
    ...baseMetadata,
    ...(currentEnvironment() === 'staging'
      ? { robots: { index: false, follow: false } }
      : {}),
  };
}
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const crashReports = pageCrashConfig();
  return (
    // The first-paint script marks <html> before React hydrates.
    <html lang="en" className="dark" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: FIRST_PAINT_SCRIPT }} />
        {crashReports && (
          <meta
            name={CRASH_CONFIG_META}
            content={JSON.stringify(crashReports)}
          />
        )}
        <CrashReports />
        <NativeShell />
        <MaintenanceBanner />
        {currentEnvironment() === 'staging' && (
          <div className="staging-banner" role="note">
            STAGING · TEST DATA
          </div>
        )}
        <AccountProvider>
          <OpeningMotion />
          <Soundtrack />
          <TextProvider>
            <AccountBoundary>
              <TutorialProvider>
                <PageChanges>{children}</PageChanges>
              </TutorialProvider>
            </AccountBoundary>
          </TextProvider>
        </AccountProvider>
        <ShortNotice />
      </body>
    </html>
  );
}
