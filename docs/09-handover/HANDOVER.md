# Handover / documentation upload protocol

Purpose: one source of truth for future GitHub changes; avoid rereading every prior chat and prevent unintended revisions. This ZIP is documentation-only overlay that includes root README + CHANGELOG and docs. It is **not** a new app starter, not deployment, no credentials. Existing scaffold paths, .gitignore, .env.example, SECURITY.md, CONTRIBUTING.md, code folders remain untouched. A few existing docs (STATUS, OPEN_ISSUES, BASELINE, STACK, root README/CHANGELOG) intentionally updated; placeholders other files remain.

## Next step after user approves MD-1
- Use corporate private repo `PlushStudios/ps-sale-management`. Do not change visibility. Start from inspected `feature/starter-v2.6` (not main); create new feature branch such as `docs/master-v2.17.8` (name proposed; verify current branch before uploading). 
- Unzip package locally. Upload **contents** (root README.md, CHANGELOG.md, docs folder) preserving original relative paths (don't nest extra root folder, don't upload ZIP as sole source); review changed files/paths; no secret, no real company data. Only intended Markdown changes. 
- Commit on docs feature branch after review with clear message (e.g. `docs: establish PS V2.17.8 master baseline`). Don't delete old branch, merge main, add environment values, activate workflow or paid hosting in this step. Reviewer inspect diff and confirm. Avoid public PR or copying content to public app.
- Follow STEP 07.04 only after verified docs branch and confirmation. If technical workflow not available in UI, do not bypass branch/access protections. Use approved Git/GitHub UI/CLI as appropriate, company account. No deployment without separately accepted gates.

## Change protocol for later agents/developers
1. Read root README + [index](../00-INDEX.md), [STATUS](../01-project/STATUS.md) and [OPEN_ISSUES](../01-project/OPEN_ISSUES.md).
2. Select affected requirement ID, read **only** relevant section/permission/rule, current code and git diff. If new user instruction differs, record explicit decision in DECISIONS and mark superseded; never silently alter other areas.
3. Make feature branch; document scope and tests, use synthetic data; if a design question remains TBD ask only at relevant gate. Verify data privacy and cost impact; no paid service, real data in repo, or deploy without approval.
4. Implement and test, update requirement/status/test evidence/change log in same PR; review, approval, reversible deployment when authorized. Snapshot version and update docs, not a divergent duplicate copy.
5. Audit events in product are separate from Git commit history; important changes include actor/date old/new reason and record ID; no sensitive data in project docs. 
6. Management Center changes are versioned DB configuration, not source edits each month. Authorization, approval, effective dates and audit retained. Company staff can edit promotions/branches/work schedules/rules through approved UI; GitHub for source code and docs only.

## Handoff check
- source reference and SHA recorded, prototype remains separate offline demo; no company secrets in docs.
- index links work in target repo, existing security policy preserved.
- Current step status truthful: document content created, upload/review not yet done, source not implemented/tested live.
- When implementing, maintain acceptance test mapping Txx and role matrix Pxx, report remaining TBD/blockers; do not claim security, free-tier or full app readiness before evidence. 
