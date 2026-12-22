# Proposed architecture — V2.17.8

**Goal:** company-owned, maintainable, private internal app and incremental cached analytics; additional monthly budget target THB 0. Proposed stack inherited from V2.6, verify compatibility/free usage before committing. No service connection/credentials/deployment created in this step.

## Components
| Component | Candidate | Responsibilities / caveat |
|---|---|---|
| Web | React + TypeScript + Tailwind + accessible components (shadcn candidate) | approved brand/UI; mobile web/PWA optional, no real secrets, no full dataset embedded. Avoid exact copying external proprietary designs |
| API | TypeScript Worker/Pages Functions (Cloudflare candidate) | authenticated CRUD, server auth/filters, audit, upload proxy or secure constrained flow, sync jobs. Test runtime/CPU/file streaming and DB driver |
| Database | Neon PostgreSQL | canonical normalized business facts, auth metadata, workflow, audit, aggregates, private file references; not image binaries |
| Auth | Better Auth candidate | username/password, MFA, sessions; verify adapter/runtime, password hashing, safe resets; approved compatible alternative if Free runtime cannot meet controls |
| Charts | Recharts or equivalent accessible chart lib | chart labels/count/amount, tables and fallback |
| OCR | local/browser Tesseract.js | image OCR Thai/English, no paid external API; human verification; self-host worker/model assets |
| Files | Google Drive corporate account via API OAuth | private evidence, version metadata in Neon, access through permission-checked backend, business-owned recovery |
| Sales | ZORT v4 read-only | cached facts, product master lookup/import, permission/API tests before real integration |
| Export | ExcelJS/compatible XLSX generator, CSV; pdf-lib/print candidate | safe server-scoped data, memory/size limits benchmark; audit |
| CI | GitHub private + Vitest/Playwright; Gitleaks/Semgrep/ZAP candidates | branch review, synthetic tests, dependency and security scan, no real data/log secrets; actual available plan/quota verify |

## Data flow and trust boundary

```mermaid
flowchart LR
  U[Authenticated company browser] -->|HTTPS session and scoped request| API[Server API / authorization]
  API -->|parameterized queries and row policy| DB[(Neon PostgreSQL)]
  API -->|private OAuth upload/reference| DR[(Company Google Drive)]
  JOB[Scheduled worker] -->|read only; server credentials| Z[ZORT]
  JOB -->|idempotent staged upsert| DB
  JOB -->|quota / scoped notifications| DB
  U -->|local OCR from authorized uploaded image| U
  U -->|confirmed extraction + evidence| API
  API -->|structured aggregates / scoped exports| U
  API -->|audit and metadata| DB
```

No public Drive links; no storage of real facts or passwords in Git or frontend assets. No AI/LLM API for sales/OCR per design. Browser fetches minimum data after ACL; no shared CDN cache of protected responses; audit access/export. Google OAuth and ZORT tokens server side only. Backup independently protected outside Git.

## Proposed repository implementation layout (not implemented)
- apps/web: routes/layout, components, auth client, view model, typed API client, UI permission hints (not security boundary).
- apps/api: sessions, auth middleware, routes/resource policy, validation, transactional services, integration adapters, uploads, exports, scheduler, health. One origin if viable; no secrets in public vars.
- packages/{database,permissions,master-data,commission-engine,promotion-engine,reward-engine,customer-analytics,validation,shared}: deterministic typed domain modules; pure rule engines plus explicit config versions; mock adapters separate.
- database/{migrations,seeds}: SQL migration ledger and synthetic-only IDs; inspect migration changes in PR.
- tests/{unit,integration,security,e2e}: requirements traceable; fixtures synthetic.
- scripts/{backup,restore,validation}; .github/workflows: CI lint/typecheck/test/scan; no service credentials in workflows without approved secrets.
- Pin dependencies via lockfile; separate local/dev/staging/prod config, dedicated least-privileged roles, never point test at production.

## API contract (PROPOSED, not endpoints live)
`GET /overview` dates/channel/branch/metric; `GET /branches/:id/reports/:date`, `POST /reports`, `PATCH /reports/:id/draft`, `POST /reports/:id/submit`, `POST /documents`, `POST /adjustments`, `POST /approvals/:id/decision`, `GET /schedule`, `POST /schedule/segments`, `GET /workspace/me`, `GET /workspace/employees/:id` management-only, `GET /earnings`, `POST /pay-periods/:id/review`, `POST /pay-periods/:id/approve`, `POST /exports`, `GET /notifications`, `POST /notifications/:id/ack`, `GET /system-health`, `POST /sync/retry`, CRUD scoped master-data. 
- Dates/IDs typed and output validated; pagination for long queries + stable ordering; reject invalid filter/permission, safe error code (401/403/409/422) without secret detail; no information leaks by error shape timing/count. JSON use decimal strings for money/minor units, UTC stamps + Bangkok business date. Use version/ETag equivalent optimistic locking plus idempotency key for submit/upload/sync/approval.
- Scope explicit in API response; server computes facts, ratios, totals, sync status and pay calculations; browser cannot submit an arbitrary final pay value or approve by changing role. Manual adjustments are separate authorized transaction with audit, not direct edit of ZORT orders.
- Protected pages no server pre-render with confidential fixtures. Route access not reliant on hidden menu. Retain only needed columns, server paginated. Exports scoped to authorized data and logged.

## Efficiency
- Seal source snapshots by source_id + source update/version/hash, only changed facts; daily aggregate materialization/recomputation affected date/branch/channel/product when changed; dashboard max 90 days; fetch prior comparable aggregate periods internally for growth. Fixed filter indexes, avoid per-user cron, one scheduled scan and batched due notifications. Record lag/retry, UTC jobs convert Bangkok day.
- Make source facts reproducible (minimal original references + hashes, normalized status history), no full raw payload duplication every day. Size/time/load tests before quotas reached. PDF/OCR/large imports not run as unbounded worker request; browser image OCR and chunked/bounded processing where safe. No storing images in Neon or duplicated in DB.
- Free runtime must meet security controls rather than weaken them. Official Workers plan limits publish request/CPU/memory/scheduled constraints, and Neon plans publish storage/compute constraints; record actual account plan, commercial usage terms, usage headroom and benchmark in O01. No paid auto-upgrade; if incompatible, propose safe free alternative and stop to obtain approval. Free may stop serving at limit; safe degradation (read last verified summary if authorized or clear unavailable, pause work with alert; never leak data).
- Private GitHub does not imply the deployed app is private; server auth still required. No public deployment of live prototype.
