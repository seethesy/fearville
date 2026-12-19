// Official UI text.
//   GET  /api/ui-text                    → { overrides } (published only, public)
//   GET  /api/ui-text?view=me            → { editor, admin }
//   GET  /api/ui-text?view=drafts        → { drafts }   (editors)
//   GET  /api/ui-text?view=history&key=  → { history }  (editors)
//   GET  /api/ui-text?view=catalog       → { keys }     (editors)
//   POST /api/ui-text { action: draft|discard|publish|revert, key, … } (editors)
import { UserError } from '@/lib/http';
import { database } from '@/db';
import { publishedText } from '@/lib/ui-text/published';
import { checkOrigin, errorResponse, json } from '@/lib/http';
import {
  catalog,
  discardDraft,
  drafts,
  history,
  publishDraft,
  requireTextEditor,
  revertText,
  saveDraft,
  textEditor,
} from '@/lib/ui-text/wiki';
export async function GET(r: Request) {
  try {
    const params = new URL(r.url).searchParams;
    const view = params.get('view');
    if (view === 'me') {
      const editor = await textEditor(r).catch(() => null);
      return json({ editor: !!editor, admin: !!editor?.admin });
    }
    if (view) {
      await requireTextEditor(r);
      if (view === 'drafts') return json({ drafts: await drafts() });
      if (view === 'history')
        return json({ history: await history(params.get('key') ?? '') });
      if (view === 'catalog') return json({ keys: catalog() });
      throw new UserError('Unknown view.');
    }
    return json({ overrides: await publishedText(database()) });
  } catch (e) {
    return errorResponse(e, r);
  }
}
export async function POST(r: Request) {
  try {
    checkOrigin(r);
    const editor = await requireTextEditor(r);
    const raw = await r.text();
    if (raw.length > 12000) throw new UserError('Request is too large.');
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (body.action === 'draft') return json(await saveDraft(editor, body));
    if (body.action === 'discard')
      return json(await discardDraft(editor, body));
    if (body.action === 'publish')
      return json(await publishDraft(editor, body));
    if (body.action === 'revert') return json(await revertText(editor, body));
    throw new UserError('Unknown action.');
  } catch (e) {
    return errorResponse(e, r);
  }
}
