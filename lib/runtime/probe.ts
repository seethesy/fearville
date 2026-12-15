import { DurableObject } from 'cloudflare:workers';
// Infrastructure reachability only.
export class EnvironmentProbe extends DurableObject {
  async fetch() {
    await this.ctx.storage.get('health');
    return Response.json({ ok: true });
  }
}
