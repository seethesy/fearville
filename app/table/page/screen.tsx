'use client';
import { useEffect } from 'react';
import { LobbyExit } from '@/components/hub/lobby-exit';
import { NightChoiceNotice } from '@/components/night-choice-notice';
import {
  PlayerEnding,
  SessionRecaps,
  useEnding,
} from '@/components/session-recap';
import { TableEffects } from '@/components/table-effects';
import { Scene } from '@/components/scene';
import { tablePlace } from '@/lib/scene';
import { playsTableMusic } from '@/lib/sound/music';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { TableMessages } from '@/components/table-messages';
import { OnlineMessages } from '@/components/online/online-messages';
import { DiscoveryWarning } from '@/components/online/discovery-warning';
import { VoiceBar } from '@/components/online/voice-bar';
import { TableActions } from '@/hooks/use-table-actions';
import { TableConnectionBanner } from '@/components/table-connection-banner';
import { TableTutorials } from '@/components/tutorials/table-tutorials';
import { type TableContext } from './display.tsx';
import {
  TableButtons,
  TableNavigation,
  TableSeatLines,
  TableStatus,
} from './header.tsx';
import { NavShell } from '@/components/nav-shell';
import { Brand } from '@/components/hub/shell';
import { TableFlow } from './flow.tsx';
import { TableSeats } from './seats.tsx';
import { SetupTab } from './setup-tab.tsx';
import { StorytellerControls } from './controls.tsx';
import { TableActionDialog } from './dialog.tsx';
import { SeatSheet } from './seat-sheet.tsx';
import { WinnersSheet } from './winners-sheet.tsx';
import { PhaseBanner, TableClock } from './banner.tsx';
import { PointOfView } from './point-of-view.tsx';
import { FirstNightNews } from './own-card.tsx';
import { TableMoments } from './moments.tsx';
import { AppearancePage, RulesPage, TableSettings } from './player-pages.tsx';
import { TableSounds } from './sounds.tsx';
import { TimeUpAlarm } from './time-up-alarm.tsx';
import { WhereNotice } from './where-notice.tsx';
import { useTonight } from './night.tsx';
import { TablePuzzle, useTablePuzzle } from './table-puzzle.tsx';
import { ChoiceReminder } from './choice-reminder.tsx';
import { LiveNotices, LiveTable } from './live-table.tsx';
import { useTabChange } from '@/hooks/use-page-motion';

/** The tab panels on screen, in the shell's page area. */
const openPanels = () => [
  ...document.querySelectorAll<HTMLElement>(
    '#main-content > [data-slot="tabs-content"]:not([hidden])',
  ),
];

/** The table's last update, until it is dismissed. */
function TableNotice({
  notice,
  setNotice,
}: Pick<TableContext, 'notice' | 'setNotice'>) {
  return notice ? (
    <div className="notice" aria-live="polite">
      <span>{notice}</span>
      <button onClick={() => setNotice('')} aria-label="Dismiss update">
        Dismiss
      </button>
    </div>
  ) : null;
}

export function TableScreen({
  socket,
  game,
  tab,
  setActiveTab,
  selected,
  settingsOpen,
  name,
  online,
  setSettingsOpen,
  ownGuide,
  sandboxPov,
  setSelected,
  setSandboxPov,
  clock,
  timer,
  button,
  refresh,
  notice,
  setNotice,
  error,
  open,
  now,
  offset,
  compact,
  core,
  pendingDeath,
  first,
  setRevealed,
  revealed,
  roleError,
  assignSeatRole,
  actionPending,
  controlPending,
  flash,
  predictions,
  setChatPlayer,
  chatPlayer,
  nightWindowActive,
  activeTab,
  rulesPage,
  openOwnRules,
  setupStep,
  setSetupStep,
  openSetupStep,
  riteGuides,
  submit,
  values,
  setValues,
  checkConfirmation,
  tablePuzzles,
}: TableContext) {
  const tonight = useTonight(game, now + offset);
  const puzzle = useTablePuzzle(tablePuzzles);
  const ending = useEnding(game);
  // The Storyteller's ending lies in the Game tab: until the next lobby
  // opens, and in that lobby while they have not left the ending themselves.
  const tellerEnding =
    game.host && ending.recap && (game.phase === 'ended' || ending.open)
      ? { ...ending, recap: ending.recap }
      : null;
  const ends = !!tellerEnding && !!ending.entering;
  useEffect(() => {
    if (ends) setActiveTab('flow');
  }, [ends, setActiveTab]);
  useTabChange(tab, openPanels);
  // The Storyteller's setup steps, before the game.
  const setup = game.host && game.phase === 'lobby' && tab === 'seats';
  const night = game.host && game.phase === 'night';
  // The private conversations every table has, told when they are on screen.
  const messages = (active: boolean) => (
    <TableMessages
      key={`${game.code}:${game.me}:${game.gameStartedAt}`}
      game={game}
      recipient={chatPlayer}
      onRecipient={setChatPlayer}
      online={socket.connected}
      refresh={refresh}
      active={active}
      compact={compact}
    />
  );
  return (
    <TableActions.Provider value={socket.fetch}>
      <LiveTable game={game} socket={socket}>
        <TableEffects music={playsTableMusic(game)}>
          <TableTutorials
            game={game}
            tab={tab}
            setTab={setActiveTab}
            dialogOpen={!!selected || settingsOpen}
          />
          <Tabs
            className="game-tabs"
            value={tab}
            onValueChange={(value) => setActiveTab(String(value))}
            orientation={compact ? 'horizontal' : 'vertical'}
          >
            <NavShell
              className={`table-shell ${game.host ? 'host-table' : 'player-table'}`}
              sideClassName="table-header"
              backdrop={
                <Scene
                  place={tablePlace(
                    // The ending keeps the winner's scene in a lobby that
                    // somebody else has opened again.
                    ending.open && ending.recap && game.phase === 'lobby'
                      ? { phase: 'ended', winner: ending.recap.winner }
                      : game,
                    setup,
                  )}
                  strip={tab !== 'flow' && !setup}
                />
              }
              brand={
                // A phone's top row has the clock where the mark was.
                compact && timer ? (
                  <TableClock timer={timer} clock={clock} />
                ) : (
                  <Brand />
                )
              }
              context={<TableSeatLines {...{ game, name }} />}
              nav={
                <TableNavigation
                  {...{ game, compact, tab, setActiveTab, setSettingsOpen }}
                  openPuzzle={puzzle.show}
                />
              }
              status={<TableStatus {...{ game, online }} />}
              actions={
                <TableButtons
                  {...{
                    game,
                    setSettingsOpen,
                    ownGuide,
                    revealed,
                    setRevealed,
                  }}
                />
              }
            >
              <PointOfView
                {...{ game, name, sandboxPov, setSandboxPov, setSelected }}
              />
              <TableConnectionBanner
                phase={socket.phase}
                retry={socket.retry}
              />
              {!(tellerEnding && tab === 'flow') && (
                <PhaseBanner
                  {...{
                    game,
                    timer,
                    clock,
                    submit,
                    controlPending,
                    socket,
                    tab,
                    setActiveTab,
                    compact,
                    rulesPage,
                  }}
                />
              )}
              <DiscoveryWarning game={game} />
              <LiveNotices {...{ game, socket, tab }} />
              {ending.recap && ending.open && !game.host && (
                <PlayerEnding
                  key={ending.recap.id + game.me}
                  game={game}
                  ending={{ ...ending, recap: ending.recap }}
                  refresh={refresh}
                  onReturn={() => setActiveTab('flow')}
                  onClose={() => {
                    ending.close();
                    setActiveTab('recap');
                  }}
                  voice={<VoiceBar game={game} session={socket.session} />}
                />
              )}
              <TableNotice {...{ notice, setNotice }} />
              {/* The night's open task says beside its fields what was refused. */}
              {!selected && error && !(night && tab === 'flow') && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              {/* The open task shows the choice itself; the other tabs say
                  that one is waiting, once the app has stopped at it. */}
              {night && tab !== 'flow' && !nightWindowActive && (
                <NightChoiceNotice
                  game={game}
                  onReview={() => setActiveTab('flow')}
                />
              )}
              <FirstNightNews game={game} now={now + offset} />
              {/* The night choice sits in the Game tab's Tonight card; from
                  any other tab, this notice leads there. */}
              {tonight.waiting && tab !== 'flow' && (
                <output className="night-choice-notice">
                  <strong>Your night choice is waiting.</strong>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => {
                      tonight.setPuzzleOpen(false);
                      setActiveTab('flow');
                    }}
                  >
                    Go to Tonight
                  </button>
                </output>
              )}
              <TableMoments
                key={game.code + game.me}
                {...{ game, revealed, setRevealed, openOwnRules, refresh }}
              />
              <TableSounds
                key={'sounds:' + game.code + game.me}
                game={game}
                at={now + offset}
              />
              <TimeUpAlarm {...{ game, offset }} />
              <WhereNotice key={'where:' + game.code + game.me} game={game} />
              <ChoiceReminder
                key={'choice:' + game.code + game.me}
                choice={tonight.waitingFor}
              />
              <TabsContent value="cosmetic" data-tutorial="cosmetic-panel">
                <AppearancePage game={game} refresh={refresh} />
              </TabsContent>
              <TabsContent
                value="recap"
                aria-label="Session Recap"
                data-tutorial="recap-panel"
              >
                <SessionRecaps
                  game={game}
                  onReopen={
                    ending.reopen &&
                    (() => {
                      ending.reopen!();
                      if (game.host) setActiveTab('flow');
                    })
                  }
                />
              </TabsContent>
              <TableFlow
                {...{
                  game,
                  refresh,
                  core,
                  setActiveTab,
                  pendingDeath,
                  first,
                  name,
                  button,
                  flash,
                  predictions,
                  openSetupStep,
                  tonight,
                  serverTime: now + offset,
                  submit,
                  controlPending,
                  socket,
                  open,
                  compact,
                  nightWindowActive,
                  clock,
                  actionPending,
                  error,
                  timer,
                  setChatPlayer,
                  ending: tellerEnding,
                }}
              />
              {game.host && game.phase === 'lobby' ? (
                <TabsContent value="seats" keepMounted aria-label="Setup">
                  <SetupTab
                    {...{
                      game,
                      refresh,
                      button,
                      open,
                      controlPending,
                      roleError,
                      assignSeatRole,
                      actionPending,
                      socket,
                      setChatPlayer,
                      setActiveTab,
                      setupStep,
                      setSetupStep,
                      submit,
                    }}
                  />
                </TabsContent>
              ) : (
                <TableSeats
                  {...{
                    game,
                    open,
                    actionPending,
                    socket,
                    compact,
                    setChatPlayer,
                    setActiveTab,
                  }}
                />
              )}
              <TabsContent
                value="messages"
                keepMounted
                data-tutorial="messages-panel"
              >
                {game.online ? (
                  <OnlineMessages
                    game={game}
                    session={socket.session}
                    connected={socket.connected}
                    active={activeTab === 'messages'}
                    text={socket.text}
                  >
                    {messages}
                  </OnlineMessages>
                ) : (
                  messages(activeTab === 'messages')
                )}
              </TabsContent>
              <TabsContent value="script" aria-label="Rules & roles">
                <RulesPage {...{ game, riteGuides, rulesPage }} />
              </TabsContent>
              {game.host && (
                <StorytellerControls
                  {...{
                    game,
                    open,
                    submit,
                    controlPending,
                    socket,
                    openSetupStep,
                    refresh,
                  }}
                />
              )}
              <TablePuzzle
                {...{ game, timer, clock, setActiveTab, tonight, puzzle }}
                session={socket.session}
              />
              <LobbyExit game={game} />
              <SeatSheet
                {...{
                  game,
                  selected,
                  setSelected,
                  submit,
                  controlPending,
                  socket,
                  setChatPlayer,
                  setActiveTab,
                }}
              />
              <WinnersSheet
                {...{
                  game,
                  selected,
                  setSelected,
                  submit,
                  controlPending,
                  socket,
                  setActiveTab,
                }}
              />
              <TableActionDialog
                {...{
                  selected,
                  controlPending,
                  setSelected,
                  submit,
                  socket,
                  game,
                  values,
                  setValues,
                  error,
                  checkConfirmation,
                }}
              />
              <TableSettings {...{ game, settingsOpen, setSettingsOpen }} />
            </NavShell>
          </Tabs>
        </TableEffects>
      </LiveTable>
    </TableActions.Provider>
  );
}
