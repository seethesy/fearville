'use client';
import { useState } from 'react';
import { PlayerTile, PlayerTiles } from '@/components/table-marks/player-tile';
import { Sheet } from '@/components/ui/sheet';
import type { GameView } from '@/lib/game/view';
import { Composer } from './conversation';
import type { useSendMessage } from './use-send-message';

/** Where the unsent message to several players is kept. */
const DRAFT = 'several';

/**
 * The Storyteller chooses players and writes once; each of them gets the
 * message in their own conversation and nobody sees who else did. The choice
 * and the text stay until they were sent.
 */
export function MessageSeveral({
  players,
  mail,
  online,
}: {
  players: GameView['players'];
  mail: ReturnType<typeof useSendMessage>;
  online: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const here = players.filter((p) => !p.departed);
  const to = here.filter((p) => chosen.includes(p.id)).map((p) => p.id);
  if (here.length < 2) return null;
  return (
    <>
      <button
        type="button"
        className="secondary full"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Message several players
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Message several players"
        footer={
          <Composer
            label="Message the chosen players"
            sendLabel={
              to.length === 1
                ? 'Send to 1 player'
                : `Send to ${to.length} players`
            }
            value={mail.draft(DRAFT)}
            onChange={(text) => mail.write(DRAFT, text)}
            onSend={() =>
              void mail.send(DRAFT, to).then((sent) => {
                if (!sent) return;
                setOpen(false);
                setChosen([]);
              })
            }
            sending={mail.sending}
            online={online}
            blocked={!to.length}
            error={mail.error(DRAFT)}
          />
        }
      >
        <PlayerTiles label="Players">
          {here.map((p) => (
            <PlayerTile
              key={p.id}
              player={{ ...p, dead: !p.alive }}
              chosen={chosen.includes(p.id)}
              onChoose={() =>
                setChosen((old) =>
                  old.includes(p.id)
                    ? old.filter((id) => id !== p.id)
                    : [...old, p.id],
                )
              }
            />
          ))}
        </PlayerTiles>
      </Sheet>
    </>
  );
}
