import handler from 'vinext/server/fetch-handler';
import { appleAppSiteAssociation } from './lib/mobile/apple-association';
import { runtimeEnvironment, environmentHeaders } from './lib/runtime/config';
import { GET as tableSocket } from './app/api/table/socket/route';
import { each } from './lib/runtime/cron';
import { table } from './lib/game/table-client';
import { lookAtTables, pruneExpired } from './lib/runtime/expiry';
import { keepQueue } from './lib/ai-games/objects';
import { rescore } from './lib/ai-games/rescore';
export { EnvironmentProbe } from './lib/runtime/probe';
export { GameTable } from './lib/game/table-object';

// Adds the environment's headers (security set, staging noindex)
// without overriding a route's own value. WebSocket upgrades (101) carry the
// socket on the original Response, so they are returned untouched.
function withHeaders(response: Response, bindings: Cloudflare.Env) {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(
    environmentHeaders(
      runtimeEnvironment(bindings as unknown as Record<string, unknown>),
    ),
  ))
    if (!headers.has(key)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const worker = {
  async fetch(
    request: Request,
    bindings: Cloudflare.Env,
    context: ExecutionContext,
  ) {
    const { pathname } = new URL(request.url);
    if (pathname === '/.well-known/apple-app-site-association')
      return withHeaders(appleAppSiteAssociation(request), bindings);
    if (pathname === '/api/table/socket')
      return withHeaders(await tableSocket(request), bindings);
    return withHeaders(
      await handler.fetch(request, bindings, context),
      bindings,
    );
  },
  // The cron trigger in wrangler.jsonc: delete rows that have lapsed, have
  // live tables look whether everyone has left them, see that the queue of AI
  // games moves, then carry on with saved AI games that need a new score.
  async scheduled(
    _controller: ScheduledController,
    bindings: Cloudflare.Env,
  ): Promise<void> {
    await each(
      () => pruneExpired(bindings.DB, Date.now()),
      () =>
        lookAtTables(bindings.DB, Date.now(), (code) =>
          table(code).lookIfLeft(code),
        ),
      () => keepQueue(bindings.DB, Date.now()),
      () => rescore(bindings.DB),
    );
  },
};
export default worker;
