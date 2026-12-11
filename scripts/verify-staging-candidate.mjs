// Production deploy gate: staging must report this exact SHA as healthy.
import { productionCandidate } from './deployment-policy.mjs';
const sha = process.env.DEPLOY_SHA;
if (!/^[a-f0-9]{40}$/.test(sha ?? ''))
  throw Error('A validated deployment SHA is required.');
let health;
for (let attempt = 0; attempt < 3 && !health; attempt++) {
  try {
    const response = await fetch('https://staging.fearville.app/api/health', {
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    if (response.ok) health = await response.json();
  } catch {
    /* Retry. */
  }
  if (!health) await new Promise((resolve) => setTimeout(resolve, 5000));
}
if (
  !health ||
  !productionCandidate(health, sha, process.env.PRODUCTION_CUTOVER_READY)
)
  throw Error(
    'Production requires FEAR-92 cutover readiness and this exact healthy staging SHA.',
  );
console.log(`Staging is healthy at ${sha}; promoting to production.`);
