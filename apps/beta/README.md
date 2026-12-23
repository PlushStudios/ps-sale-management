# Secure synthetic review beta (V2.17.8)
This is a separate review surface, not the foundation production application. No ZORT, real account, payroll, staging database, or real business records are used. Role selector after login simulates all three roles; it does not grant real permissions. Prototype changes: replaces the fake Login Demo header button with Logout and labels role simulation. In-page edits are transient, as in the approved offline prototype. The previously supplied test password is deliberately not committed or activated; use a new private password ≥16 characters.

## Local review
Node 24; from this directory, run `npm test`. Create a password hash without placing the password in command history:
```sh
read -rs -p 'New beta password: ' BETA_INPUT; echo
export BETA_PASSWORD_HASH="$(printf '%s' "$BETA_INPUT" | node --input-type=module -e 'import {passwordHash} from "./auth.mjs"; let p=""; for await(const c of process.stdin)p+=c; console.log(await passwordHash(p));')"
unset BETA_INPUT
npm start
```
Open http://127.0.0.1:3030, username Test. Memory store is loopback-only; no public access.

## Hosting gate (NOT deployed)
Vercel Hobby is restricted to personal/noncommercial use; do not deploy this company beta unless eligible under confirmed terms or an authorized compatible zero-cost alternative is selected. Do not disable existing project's deployment protection: old public static HTML must never be exposed. The included Vercel adapter is a candidate, not a verified deployment. Validate install/build, routing (including direct function path), form parsing, source denial, cookies, origin, no-cache, login success and logout replay on the actual deployment before public access. Existing application and DB untouched.
- Root: apps/beta, output public (empty), private HTML included only in function bundle.
- Separate isolated database ps_beta_auth and least-privilege ps_beta_runtime role, not the existing real import database or owner. schema.sql must be reviewed and run ONLY there. Confirm quotas and permission before provisioning. Sensitive env values: BETA_DATABASE_URL (TLS verify-full), BETA_PASSWORD_HASH, BETA_ORIGIN (exact HTTPS origin). Never expose secrets to client or Git. Hosted mode refuses memory storage and checks database/role.
- Session tokens random, only hash stored, expiry 30 minutes; server-side logout revocation. Shared database limit 10 attempts per minute globally; temporary global lockout is an availability tradeoff, not adequate production abuse protection. No MFA or real account management. Auth is only for synthetic data; a logged-in tester can view/download all synthetic content. 
- Local tests: password hashing, server config refusal, HTTP login/denial, CSRF origin, cookie, expiry, logout revocation, and rate limit. Actual Vercel and PostgreSQL integration tests remain outstanding. Browser visual test remains outstanding.
