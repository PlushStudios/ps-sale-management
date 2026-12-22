# Acceptance / regression / release tests — planned, not executed on production

Tests use fictional employees Demo A/B/C, fake sales/products/docs/rules; no real files or credentials. V2.17.8 offline prototype mock JS checks were performed in prior turn, not equivalent to production API, DB, device or security tests. For every ID, record commit hash, environment, fixture version, expected vs actual, pass/fail, evidence, date/reviewer; fix failing P0 and repeat. Test real PC/iOS/Android with synthetic test account; do not treat screenshots as backend security. 
Layers: U=unit, I=integration/API/DB, E=E2E/UI, S=security, O=operational; scope IDs from baseline. Add automated tests in existing tests folders as app is built.

## Identity, permissions & privacy
| Test | Req | Layer | Scenario and expected |
|---|---|---|---|
| T01 | IAM-01, SEC-01 | S/E | Anonymous direct API/page/file/export unauth; no names, sales/personal data in HTML/assets/response; login redirect or safe 401 |
| T02 | IAM-01/MD | S/I | Administrator creates Manager, Manager Staff only within assigned scope. Manager can't assign Admin or create Manager. Staff cannot create accounts; no public registration; archived/revoked cannot login |
| T03 | IAM-01 | S/I | Temporary password forces change, reset doesn't reveal old, token one-time/expiry, MFA enrollment/recovery proper, rotation invalidates sessions; no password/secret logged |
| T04 | IAM-02/P10 | S/E | Staff A/B unique IDs even identical name; team Calendar day/week/month and actual/OT/assignment visible; branch and employee selectors work; no Fairness. No salary, reason/private complaint in returned roster data |
| T05 | SCH-02/P11 | S/I | Staff tries direct PUT/POST roster/staffing/OT approval for peer and self unauthorized. Deny; self request works; underlying DB unchanged |
| T06 | PAY-04/P15 | S/E | Staff A workspace tasks/schedule/earnings only A. B own correct data when authenticated. Request /workspace/employees/B, pay/export direct ID, switch role via client, cached data and stale sessions denied; no Demo B pay in A API payload |
| T07 | PAY-04/P16 | S/I | Manager all-person view and selected individual without commission rules grant; can review/correct/confirm authorized. Cannot escalate export/rules or final pay approval; data scope enforced. Admin views every permitted employee |
| T08 | PAY-05/P28 | S/I | Private request A not B; ordinary pay correction assigned Manager can view, independent complaint restricted Admin. Reject forged assignee/record id; avoid sensitive reasons in team schedule or broadcast |
| T09 | P05–09 | S/I | All authenticated users see other branch doc STATUS only; Staff A can't download other branch confidential slip or brute-force Drive reference. Allowed branch upload succeeds and updates audit; no public link |
| T10 | NFR-01 | S/I | DB direct role query RLS company/employee; app DB role not migration owner; pool context cleared; parallel A/B requests cannot leak. Unauthorized branch/filter/export/list/detail denial |
| T11 | P21–26 | S/I | grant/revoke effect immediately, stale session/cache invalidated; denied Manager export without delegation then succeeds scoped with grant; Staff denied all export; fields/logs exactly scope |
| T12 | SEC-05 | S/I | injection in SKU, report notes, import filenames/Excel strings, URL, role ID, massive date range; safe encoding/parameter validation, CSV formula injection escaped, CSRF blocked, rate limits; no secrets/raw PII in errors |
| T13 | SEC-08 | S/I | race duplicate report submits, approvals on stale version, self-approval, replay adjustment. Atomic unique records, conflict 409 safe, cannot approve own governed proposal; before/after actor and time logged |
| T14 | SEC-13 | S/E | role switch/logout/multiple tabs/shared device; cached private state cleared, no shared/public caches, no prior employee data accessible in browser routes |

## Dashboard, master data & analytics
| Test | Req | Layer | Scenario and expected |
|---|---|---|---|
| T15 | SAL-01–03 | U/I/E | all branches vs Central World + channel filters correct; date day/week/month/calendar, inclusive 90 allowed, 91 rejected both API/UI; no unnecessary per-view ZORT calls; week starts Mon, timezone dates |
| T16 | SAL-03 | U | fake net 10,000/target 8,000/bills 4/qty 8 → 125% achievement, ATV 2,500, ATP 1,250, UPT 2.0; zero/missing denominators N/A; no claim active % TBD |
| T17 | SAL-02/PAY | U/E | compare like 1–20, MoM/YoY with base >0, missing/zero N/A; no comparing partial to full unlabelled; actual date/source/coverage labels |
| T18 | SAL-04 | U/E | Top 5 ordering by QTY vs Net Sales, row on desktop mobile readable; collection/product sums reconcile, same scope and unmapped bucket, mode respective number+share only; no negative donut artifacts, no overlap |
| T19 | SAL-05/REP-07 | U/E | 100 passers, 20 visitors, 8 purchasers→20% capture/40% conversion; TH 2/8→25% (2); country search/reorder all countries incl unknown, zero vs blank, ambiguous coverage warning; no inferred missing data |
| T20 | SAL-05 | E/I | weekday Mo–Su hourly scale uses actual timestamp, absent hourly info N/A; branch/time scoped |
| T21 | SAL-06 | U/E | branch A 10/100 cancels=10%; branch B 5/50=10%, aggregate 15/150=10%; rate gauges separate, not sum. Counts unique order, reasons/product chart labels actual attribution; unknown not fabricated, cancel value not subtract twice |
| T22 | MD-01 | I/E | add branch/channel, update employee display name, archive referenced branch; prior facts remain attributed by ID; filters update; audit and approval log |
| T23 | MD-02 | U/I | import SKU variants SHO-S-BIM2-PLAIN-LPK-36/37 match terminal 2 digits; wrong color/three digits no; model+color normalize, exact precedence/conflict review; no unmapped double counts; historical mapping version stable |
| T24 | MD-03 | U/E | promotion 40%, bundle/BOGO, effective month + multi branches, drafts not staff visible, approve new revision; usage from linked events only, unknown not fake |
| T25 | SAL-07/OPS-03 | E/S | reorder/hide personal dashboard; no permission bypass; XLSX CSV reflect filters and data fields; include period/freshness and history; PDF/Print scoped; inline dropdown in filter row, mobile wraps |
| T26 | NFR-03 | I/O | 90-day summary performance with bounded memory/index and pagination, no duplicate raw facts or repeated source request; track query/compute/storage usage; define benchmark targets after user volume known |

## Reports, documentation and OCR
| Test | Req | Layer | Scenario and expected |
|---|---|---|---|
| T27 | REP-01/02 | I/E | A/B same branch/date edit shared draft concurrently, version conflict or controlled merge, one report key; confirm review/submit, author/time, all status updates; post-submit traffic edit approval with reason before effective |
| T28 | REP-03 | E/I | wizard required Daily Sale cannot skip; no card payment conditional N/A with reason; QR/Alipay, Cash & Float optional, cash deposit if cash, back/skip/add valid; online direct payment branch requirements configurable; nonworking/closed branch no inappropriate reminder |
| T29 | REP-04 | I/E | upload JPEG/WebP/PNG test allowed format, too large/invalid MIME fail; camera/files mobile; interrupted upload retry idempotent; duplicate content association controlled; private original version immutable; late return Other Documents reason requires manager/admin confirmation, no overwrite |
| T30 | REP-03/05 | U/I | Dec11 cash sales deposit Dec12, matching original business date; deposit not extra sales; multiple slips/partial settlement sum only documented allocation; fee/timing discrepancy flagged |
| T31 | REP-05 | U/E | expected 100.00 actual 99.75 → signed difference -0.25, discrepancy; 100/100 Matched; unknown expected N/A, unverified OCR Pending; conditional no payment N/A; compact verification status visible, no duplicate tab |
| T32 | INT-02 | I/E | synthetic Thai/English slips clear/blurry/rotated, OCR confidence/candidate fields, manual override reason and reviewer; no automatic approval, no external OCR upload; PDF unsupported direct OCR uses approved manual/offline path |
| T33 | REP-06 | U/I/O | report Dec11 deadline Dec12 13:00 Bangkok; completed 12:59 no reminder, missing 13:00/13:15/13:30 dedup all roles status only; add outstanding evidence stops reminder; submitted corrections approval separate |
| T34 | REP-07 | U/E | country counts left country/right numeric, add/remove/reorder, unknown, nonnegative integers, sums vs purchasers; notes free text rain/tours escaped; confirmation and visible audit status |
| T35 | OPS-02 | I/E | 09:00 sync fail notify Manager/Admin with sanitized reason, staff stale/no data not false success; Manager schedule change alert Administrator; pending doc/rule/adjustment notifications scoped/dedup |
| T36 | INT-02 | S/O | Drive OAuth scope/private path, revoke token -> clear reauth alert, file_id guessing fails, no public sharing; quota limit/usage threshold exactly ≤3GB warning, unknown quota N/A, recover notification/dedup, no automatic delete/upgrade |

## Schedule, payroll and incentives
| Test | Req | Layer | Scenario and expected |
|---|---|---|---|
| T37 | SCH-01 | E | Staff and Manager team view same operational data; Week/Day/Month incl leap February & custom Range, names-only team by branch, individual detail with times; staffing donut counts assignments and unique people separate |
| T38 | SCH-02 | U/I | 10:00–19:00 minus 60min=480 normal (no OT); 10:00–20:00 minus 60=540 net minus60 OT=480 normal; overlap invalid, breaks/OT>net invalid, leave no working parts; 4h/4h split in different branches separate, no double count |
| T39 | SCH-03/04 | E/I | manager changes actual due emergency, reason & audit, admin notification; verify approval; staff read-only with own request. OT shows duration not money; Fairness only Admin and true data/N/A (no example ranking real people) |
| T40 | PAY-01 | I/E | owner sets monthly KPI Manager allocates weights; draft staff cannot see; approval publishes applicable scope, later change new version; no stale/self approvals, no planned vs actual conflation |
| T41 | PAY-02 | U | synthetic daily pool 300, weights 1/0.5/0.5 -> 150/75/75, only 0.5 -> 150 unallocated150 under baseline max(1,sum), branch split and under-minimum reason, OT excluded. Production policy config approved before use |
| T42 | PAY-02 | U | monthly highest vs cumulative example 30k/100,50k/200,55k -> 200 or 300 depending explicit config; weighted days/hour equivalent, zero denominator flags, amounts sum/share residual correct, not actual rates |
| T43 | PAY-02/03 | U/I | incentive product/collection qty threshold demo 10 pairs, 7 current remaining3; noncash reward separate, no fractional reward auto, stacking explicitly allowed/excluded, unapproved not active |
| T44 | PAY-03 | I | missing document still estimated, disputed component flagged; no automatic zero. Changed ZORT fact/attendance reruns calculation idempotently, same rule version/source lineage, correction after lock adjustment |
| T45 | PAY-04/05 | I/E | select B Manager review; edit correction with reason/amount validation, confirm current reviewed close once and notify Admin; staff B own result updates, staff A never sees B. No automatic final approval/paid; locked period direct mutation rejected |
| T46 | PAY-05 | I/S | post-close adjustment request pending, Manager cannot reopen/override; Administrator independent approval/reopen provisional/new delta for locked month; original preserved, notify, recalculation and approval required |
| T47 | PAY-07 | E/S | earnings summary all-person/individual filter same as export data; MoM if comparable; export history timestamps and scope; print/Excel CSV clean layout; estimated vs final clearly labeled; HR final only after approval & permission |
| T48 | NFR-02 | E | My Workspace schedule/tasks before earnings, no active promotions duplicate, Staff menu immediately after schedule, conditional visibility; notification & settings not mixed; no unexpected changes elsewhere |

## Operations/integration release
| Test | Req | Layer | Scenario and expected |
|---|---|---|---|
| T49 | INT-01 | I/O | simulated ZORT update and pagination, repeated run same records idempotent, partial fetch failure doesn't erase/cancel records/advance complete watermark; late order/refund updates increment revision and aggregates only affected partition |
| T50 | INT-01 | U/O | local 09:00 → UTC 02:00, final day (incl Feb/leap/Dec) 23:59 →16:59 UTC, proposed next-month 00:15 = prev day UTC17:15, idempotent manual+scheduled overlap; incomplete snapshot stays last good with stale label |
| T51 | INT-01 | I | month-end staged recheck detects new/changed/cancelled per channel, notes no duplicate orders; source status changes reflected, locked payroll no overwrite |
| T52 | NFR-01 | O/S | secret scan current/history, dependency and permission review, GitHub CI synthetic, no actual secrets/docs/records in artifact, safe redacted incident logs; rollback and revoke sessions test |
| T53 | NFR-01/02 | O | encrypted backup + separate authorized restore to isolated dev; validate row counts/version/Drive pointers and auth recovery, RPO/RTO reviewed; quota headroom measured with real account plan before use; no paid upgrade |
| T54 | NFR-02 | E | responsive PC (1280/1440), 390/360 iOS/Android real Safari/Chrome, long Thai/English labels/sku, calendar month/detail tables/print, icons and keyboard/focus/text contrast; no overlaps/horizontal layout except intended local scroll |
| T55 | REP-04/NFR | E/S | network interruption/retry, camera permission denied, upload failure, expired token, safe draft recovery and no browser cache personal leak; clear confirmations/audit and status; missing data not zero |
| T56 | OPS-01 | E/I | settings icon distinction, add/archive master and workflow, version and actor timestamp e.g. update (Thai/English names); no deleting referenced records, no arbitrary unmanaged edit |
| T57 | NFR-01 | S/O | attempt raw URL of export/Drive, unauthorized actor; request denied, no public CDN caches, files non-executable and no embedded secret; session/revocation and roles tested server side |
| T58 | NFR-03/OPS | O/I | verify daily quota snapshots and usage warnings, bounded parallelism/backlog, retry caps, no paid plan changes; dashboard load avoids repeated ZORT reads under common query load |

## Release exit criteria
- All P0 issues resolved, source/account/rules verified and approved; role tests T01–14, T45–46, T52–57 executed in real implementation. No security bypass / unredacted data, no payroll incorrectness.
- UAT Administrator/Manager/Staff separately sign off using synthetic staging then limited authorized company data after privacy/security gates. Physical devices and accessibility reviewed.
- CI results, source mapping, versioned rule approval, reconciliation tests, backup restore, quota estimates, recovery runbook documented. No merging/deploying solely because HTML prototype passed mock; independent review and Administrator go-live approval.
