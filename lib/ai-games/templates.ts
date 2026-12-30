// Setups an admin kept under a name. Every admin sees and changes the same
// ones, so a change names the revision it was made from and is refused when
// there has been another since.
import { UserError } from '../http/response.ts';
import { readRun } from './settings.ts';

export type Template = {
  id: string;
  name: string;
  /** As they were saved, by this build or by an older one. */
  settings: unknown;
  revision: number;
};
export const LONGEST_NAME = 60;

type Row = Omit<Template, 'settings'> & { settings: string };
const opened = ({ settings, ...row }: Row): Template => ({
  ...row,
  settings: JSON.parse(settings) as unknown,
});
const COLUMNS = 'SELECT id,name,settings,revision FROM ai_templates';
export async function templatesOf(db: D1Database): Promise<Template[]> {
  const { results } = await db
    .prepare(`${COLUMNS} ORDER BY lower(name)`)
    .all<Row>();
  return results.map(opened);
}

function readName(v: unknown): string {
  const name = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!name) throw new UserError('Give the template a name.');
  if (name.length > LONGEST_NAME)
    throw new UserError(`A name has at most ${LONGEST_NAME} characters.`);
  return name;
}
async function nameTaken(db: D1Database, name: string, id = '') {
  const row = await db
    .prepare(
      'SELECT name FROM ai_templates WHERE lower(name)=lower(?) AND id!=?',
    )
    .bind(name, id)
    .first<{ name: string }>();
  if (row)
    throw new UserError(
      `There is a template called ${row.name} already. Choose another name.`,
    );
}

export type TemplateChange = {
  /** What it does, for the admin history. */
  did: 'save' | 'update' | 'rename' | 'delete';
  id: string;
  name: string;
  statement: D1PreparedStatement;
  /** The revision it has to be at for the statement to be right. */
  from?: number;
};
/**
 * The change a request asks for, checked. The statement leaves a template
 * that is at another revision alone; whoever runs it makes sure of `from`.
 */
export async function templateChange(
  db: D1Database,
  body: Record<string, unknown>,
  now: number,
): Promise<TemplateChange> {
  const { action } = body;
  if (action === 'save') {
    const name = readName(body.name);
    await nameTaken(db, name);
    const id = crypto.randomUUID();
    return {
      did: action,
      id,
      name,
      statement: db
        .prepare(
          'INSERT INTO ai_templates(id,name,settings,changed) VALUES (?,?,?,?)',
        )
        .bind(id, name, JSON.stringify(readRun(body.settings)), now),
    };
  }
  if (action !== 'update' && action !== 'rename' && action !== 'delete')
    throw new UserError('Choose what to do with this template.');
  const row = await db
    .prepare(`${COLUMNS} WHERE id=?`)
    .bind(String(body.id))
    .first<Row>();
  if (!row) throw new UserError('This template was deleted.', 404);
  const from = Number(body.revision);
  if (row.revision !== from)
    throw new UserError(
      `Somebody else changed ${row.name} in the meantime. Use it again to see how it is now, or save yours under another name.`,
      409,
      'AI_TEMPLATE_CHANGED',
    );
  const { id } = row;
  const at = [id, from] as const;
  switch (action) {
    case 'update':
      return {
        did: action,
        id,
        name: row.name,
        from,
        statement: db
          .prepare(
            'UPDATE ai_templates SET settings=?,changed=?,revision=revision+1 WHERE id=? AND revision=?',
          )
          .bind(JSON.stringify(readRun(body.settings)), now, ...at),
      };
    case 'rename': {
      const name = readName(body.name);
      await nameTaken(db, name, id);
      return {
        did: action,
        id,
        name,
        from,
        statement: db
          .prepare(
            'UPDATE ai_templates SET name=?,changed=?,revision=revision+1 WHERE id=? AND revision=?',
          )
          .bind(name, now, ...at),
      };
    }
    case 'delete':
      return {
        did: action,
        id,
        name: row.name,
        from,
        statement: db
          .prepare('DELETE FROM ai_templates WHERE id=? AND revision=?')
          .bind(...at),
      };
  }
}
