// Shared HTTP helpers (FEAR-6): responses, error classification, origin
// check, credential readers and rate limits. This entry and `lib/http/`
// import nothing from a `lib/<domain>/` folder; only `db/`.
export {
  json,
  errorResponse,
  checkOrigin,
  RATE_LIMITED,
} from './http/response';
export { cookieName, hash, readCookie, tokenOf } from './http/credentials';
export { limited, limitedBy } from './http/rate-limit';
