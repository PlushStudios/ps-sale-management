# Cloudflare alternative — synthetic review only

Free-plan candidate. Cloudflare Workers Free has request and CPU quotas; D1 Free has read/write and storage ceilings. Do not upgrade, add a paid product, or connect Neon/ZORT. No changes to existing Vercel deployment. This candidate is NOT yet deployed or verified on Cloudflare.

Design: Workers serves login publicly, checks cookie/session against isolated D1 before returning private prototype HTML. The HTML is imported as a text module into the Worker bundle and never deployed as static assets. No data files are published. Fake role switch remains synthetic only. Shared global limiter 10 attempts/minute protects the login but intentionally can temporarily block all testers. Once authenticated, users can view and export synthetic content. No real data or accounts. Test credentials must be private, fresh randomly generated 192-bit hex password; previously disclosed password is not activated. HMAC verifier key and MAC are Worker secrets. Session tokens are stored only as hashes, are revoked on logout, expire after 30 minutes, and cannot survive verifier rotation. No external data requests from UI.

## Deployment checklist (account owner)
1. Verify Workers Free account and current applicable terms, do not enable billing or paid usage. In Cloudflare create D1 database `ps-beta-auth` with no business data.
2. With reviewed Wrangler CLI version, working directory `apps/beta/cloudflare`, copy `wrangler.example.jsonc` to private local `wrangler.jsonc`; replace database ID and exact HTTPS origin for the allocated workers.dev hostname. Never set assets directory.
3. Apply `schema.sql` to the isolated D1 database: `npx wrangler d1 execute ps-beta-auth --remote --file=schema.sql`. Check free quota and binding; no real data.
4. In a private terminal run `node generate-credential.mjs`; store password securely outside repository. Set `BETA_AUTH_KEY` and `BETA_AUTH_MAC` as encrypted Worker secrets (do not add them to files or Git). Keep configuration fail-closed while setup incomplete.
5. Dry run bundle before upload: `npx wrangler deploy --dry-run`. Confirm prototype is bundled as text, no static assets. Deploy in Free plan only. Do not enable preview URLs or custom domains. Check dashboard secrets and exact origin.
6. On actual HTTPS URL: confirm anonymous login page, denied /beta, 404 on direct prototype/worker/source paths, correct/wrong password, origin check, no-store, cookie Secure/HttpOnly/SameSite, replay denial after logout, secure session expiry and limiter. Only distribute the URL AND separately communicate password after verification. Do not expose old Vercel deployment.

## Tests
`node --test test/core.test.mjs` (Node 24). 3 local test suites pass against a SQLite D1-compatible test adapter with actual prototype. Actual Worker build/runtime, D1 integration and deployment still need verification.
