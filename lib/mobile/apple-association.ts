// iOS 17+ Universal Links.
import { APPLE_TEAM_ID, appleBundleID } from './apple-app.ts';

const apps: Record<string, string> = {
  'fearville.app': `${APPLE_TEAM_ID}.${appleBundleID('production')}`,
  'staging.fearville.app': `${APPLE_TEAM_ID}.${appleBundleID('staging')}`,
};

export function appleAppSiteAssociation(request: Request): Response {
  const host = new URL(request.url).hostname;
  const appID = Object.hasOwn(apps, host) ? apps[host] : undefined;
  if (!appID) return new Response('Not found', { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const body = {
    applinks: {
      details: [
        {
          appIDs: [appID],
          components: [
            {
              '/': '/table',
              '?': { code: '?*' },
              comment: 'Table invitations',
            },
            {
              '/': '/friends',
              comment: 'Friend requests and game invitations',
            },
          ],
        },
      ],
    },
  };
  return new Response(request.method === 'HEAD' ? null : JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
