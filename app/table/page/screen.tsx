'use client';
import AppLink from '@/components/app-link';
import { LobbyExit } from '@/components/hub/lobby-exit';
import { NightChoiceNotice } from '@/components/night-choice-notice';
import { NightIntroduction } from '@/components/night-introduction';
import { SphinxGlimpse } from '@/components/sphinx-glimpse';
import {
  GameEndPopup,
  PlayerEnding,
  SessionRecaps,
  useEnding,
} from '@/components/session-recap';
import { AvatarPicker } from '@/components/avatar-picker';
import { TableEffects } from '@/components/table-effects';
import { Scene } from '@/components/scene';
import { tablePlace } from '@/lib/scene';
import { playsTableMusic } from '@/lib/sound/music';
import { SettingsPanel } from '@/components/hub/settings';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TableMessages } from '@/components/table-messages';
import { OnlineMessages } from '@/components/online/online-messages';
import { DiscoveryWarning } from '@/components/online/discovery-warning';
import { HouseRequests } from '@/components/online/house-requests';
import { TableActions, TableOnline } from '@/hooks/use-table-actions';
import { TableConnectionBanner } from '@/components/table-connection-banner';
import { TableMembership } from '@/components/table-membership';
import { RulesReference } from '@/components/rules-reference';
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
import { PhaseBanner, TableClock } from './banner.tsx';
import { PointOfView } from './point-of-view.tsx';
import { TableMoments } from './moments.tsx';
import { TableSounds } from './sounds.tsx';
import { useTonight } from './night.tsx';
import { useTabChange } from '@/hooks/use-page-motion';

/** The tab panels on screen, in the shell's page area. */
const openPanels = () => [
  ...document.querySelectorAll<HTMLElement>(
    '#main-content > [data-slot="tabs-content"]:not([hidden])',
  ),
];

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
  activeTab,
  setupStep,
  setSetupStep,
  openSetupStep,
  riteGuides,
  actionControl,
  submit,
  confirmation,
  followChoice,
  setFollowChoice,
  effectiveValues,
  setValues,
  checkConfirmation,
}: TableContext) {
  const tonight = useTonight(game, now + offset);
  const ending = useEnding(game);
  useTabChange(tab, openPanels);
  // The Storyteller's setup steps, before the game.
  const setup = game.host && game.phase === 'lobby' && tab === 'seats';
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
      <TableOnline.Provider value={socket.connected}>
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
                    ending.open && ending.recap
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
                <TableNavigation {...{ game, compact, tab, setActiveTab }} />
              }
              status={<TableStatus {...{ game, online }} />}
              actions={
                <TableButtons {...{ game, setSettingsOpen, ownGuide }} />
              }
            >
              <PointOfView
                {...{ game, name, sandboxPov, setSandboxPov, setSelected }}
              />
              <TableConnectionBanner
                phase={socket.phase}
                retry={socket.retry}
              />
              <PhaseBanner
                {...{
                  game,
                  timer,
                  clock,
                  button,
                  refresh,
                  tab,
                  setActiveTab,
                  compact,
                }}
              />
              <DiscoveryWarning game={game} />
              <HouseRequests
                game={game}
                session={socket.session}
                connected={socket.connected}
              />
              {ending.recap && game.host && (
                <GameEndPopup
                  game={game}
                  ending={{ ...ending, recap: ending.recap }}
                  refresh={refresh}
                  onReturn={() => setActiveTab('flow')}
                />
              )}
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
                />
              )}
              {notice && (
                <div className="notice" aria-live="polite">
                  <span>{notice}</span>
                  <button
                    onClick={() => setNotice('')}
                    aria-label="Dismiss update"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              {!selected && error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              {game.host && (
                <NightChoiceNotice
                  game={game}
                  onReview={() => {
                    const c = game.controls.find((c) => c.action === 'night');
                    if (c) open(c);
                  }}
                />
              )}
              {game.glimpse && (
                <SphinxGlimpse
                  key={game.glimpse.id}
                  glimpse={game.glimpse}
                  now={now + offset}
                />
              )}
              {game.nightIntroduction && (
                <NightIntroduction
                  key={game.nightIntroduction.id}
                  information={game.nightIntroduction}
                />
              )}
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
              <TableMoments key={game.code + game.me} game={game} />
              <TableSounds
                key={'sounds:' + game.code + game.me}
                game={game}
                at={now + offset}
              />
              <TabsContent value="cosmetic" data-tutorial="cosmetic-panel">
                {!game.host && game.phase === 'lobby' && (
                  <>
                    <AvatarPicker
                      key={'avatar:' + game.code + game.me}
                      game={game}
                      refresh={refresh}
                    />
                    <TableMembership
                      key={game.code + game.me}
                      game={game}
                      refresh={refresh}
                      cosmetic
                    />
                  </>
                )}
              </TabsContent>
              <TabsContent
                value="recap"
                aria-label="Session Recap"
                data-tutorial="recap-panel"
              >
                <SessionRecaps game={game} onReopen={ending.reopen} />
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
                  setRevealed,
                  revealed,
                  flash,
                  predictions,
                  openSetupStep,
                  tonight,
                  serverTime: now + offset,
                  submit,
                  controlPending,
                  socket,
                  open,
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
                <div data-tutorial="rules-panel">
                  <h2>Rules & roles</h2>
                  <AppLink className="quiet-link" href="/rules">
                    Open the full reference page →
                  </AppLink>
                  <RulesReference
                    table={game.script}
                    riteGuides={riteGuides}
                    strength={game.host}
                  />
                </div>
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
                  }}
                />
              )}
              <LobbyExit game={game} />
              <TableActionDialog
                {...{
                  selected,
                  controlPending,
                  actionPending,
                  setSelected,
                  actionControl,
                  submit,
                  confirmation,
                  socket,
                  game,
                  open,
                  name,
                  followChoice,
                  setFollowChoice,
                  effectiveValues,
                  setValues,
                  error,
                  checkConfirmation,
                }}
              />
              <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                <DialogContent className="settings-dialog">
                  <DialogHeader>
                    <DialogTitle>Settings</DialogTitle>
                  </DialogHeader>
                  <SettingsPanel />
                </DialogContent>
              </Dialog>
            </NavShell>
          </Tabs>
        </TableEffects>
      </TableOnline.Provider>
    </TableActions.Provider>
  );
}
