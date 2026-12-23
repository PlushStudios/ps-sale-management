-- TEST BRANCH ONLY (Neon schedule-v1-test). The only database login the test link may use.
-- It owns nothing and reads nothing by itself: the server must switch to ps_app_runtime inside each transaction.
-- Starts with a random password nobody sees, because Neon can only reset a role that already has one. The owner then
-- generates the real one (branch > Roles > ps_app_login > Reset password); it goes only into Vercel, never into Git or chat.
DO $login$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ps.company WHERE id='d0000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Demo seed not found: wrong branch'; END IF;
 CREATE ROLE ps_app_login LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS CONNECTION LIMIT 20;
 EXECUTE format('ALTER ROLE ps_app_login PASSWORD %L','Aa1_'||gen_random_uuid()||gen_random_uuid());
 GRANT ps_app_runtime TO ps_app_login;
END
$login$;
