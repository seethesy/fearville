import type { TableNotice } from '@/lib/game/storyteller/table';

export type AiTableNotice = TableNotice;

/**
 * What a table the AI Storyteller runs is, said the same way wherever a
 * person meets one before taking a seat: on the join dialog, on an
 * invitation and in the table's own lobby.
 */
export function AiTableFacts({ notice }: { notice: AiTableNotice }) {
  return (
    <ul className="ai-table-facts">
      <li>
        <strong>No person is the Storyteller.</strong> The app deals every
        character in private and runs each night and day. Nobody at the table
        sees another player’s character.
      </li>
      <li>
        {notice.casual ? (
          <>
            <strong>Not rated.</strong> It changes nobody’s Elo.
          </>
        ) : (
          <>
            <strong>Rated.</strong> It changes the Elo of everyone who plays
            with an account.
          </>
        )}
      </li>
      <li>
        <strong>
          {notice.minSeats} to {notice.seats} players.
        </strong>{' '}
        A game starts once everyone at the table has a seat, from{' '}
        {notice.minSeats} players up. The table closes at {notice.seats}.
      </li>
      <li>
        {notice.online ? (
          <>
            <strong>Online Play.</strong> The table talks in the Village Square,
            a text chat for everyone at it.
          </>
        ) : (
          <>
            <strong>In person.</strong> The table talks face to face. There is
            no chat in the app.
          </>
        )}
      </li>
      {notice.asksToRead && (
        <li>
          <strong>Reading public claims.</strong> The organizer asks every
          player whether the AI Storyteller may read what is said to the whole
          table. It does only if all of them agree in the lobby, and you can
          play without agreeing.
        </li>
      )}
      {notice.rite && (
        <li>
          <strong>Night Rite.</strong> From the second night everyone solves a
          puzzle with a vigil drawn at random. If enough vigils finish, spent
          abilities come back.
        </li>
      )}
    </ul>
  );
}
