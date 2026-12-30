-- The admin API already has access to nicknames and member sessions.
GRANT SELECT(created_at, updated_at), UPDATE(state) ON "zz-user" TO zz_admin_api;
