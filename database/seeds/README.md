# database/seeds
Synthetic test data only. No passwords or live configuration in this directory.

For the isolated Neon branch `schedule-v1-test` only, after migrations 0001–0005, in this order:
1. `schedule_demo.sql` — demo company, people, shifts and targets. Refuses a database that already has a company or imported records.
2. `test_login.sql` — restricted database login for the test link, created with a random password nobody sees; the owner resets it in the Neon console.
