// The iPhone app's registered identities. Keep them in sync with
// mobile/ios/App/Config/Identity.xcconfig.
import type { RuntimeEnvironment } from '../runtime/config';

export const APPLE_TEAM_ID = 'TV2PQGFFGU';
const PRODUCTION = 'app.fearville';
const STAGING = 'app.fearville.staging';

/** The bundle ID of the app that opens this environment's site. */
export const appleBundleID = (environment: RuntimeEnvironment) =>
  environment === 'staging' ? STAGING : PRODUCTION;
