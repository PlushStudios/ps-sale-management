# Foundation.1 — local developer checkpoint

This is a supplemental overlay, not a production build. Existing V2.17.8 design and master documentation remain the source of truth. Extract into a separate local development folder to review and test. Merge file paths into the approved private Git branch only after verifying its current contents; do not upload the ZIP as application source. Do not execute the SQL on production. No credentials, company sales, employee records or real document images are included.

Node 24 or later:
    npm test
    npm run check
    npm run dev
Local progress: http://127.0.0.1:4178/progress
Local health: http://127.0.0.1:4178/health
All business endpoints currently return 401 intentionally. This server is a readiness gate, not the company app. Production start is disabled.

Read docs/01-project/FOUNDATION_PROGRESS.md before proceeding.
