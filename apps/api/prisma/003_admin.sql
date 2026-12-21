-- Apply after the original schema. This migration does not replace existing accounts or jobs.
BEGIN;
ALTER TABLE "zz-staff" ADD COLUMN login varchar(48) UNIQUE,
  ADD COLUMN password_hash text,
  ADD CONSTRAINT staff_login_pair CHECK ((login IS NULL) = (password_hash IS NULL));

CREATE TABLE "zz-role" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(60) NOT NULL UNIQUE,
  pages jsonb NOT NULL CHECK (jsonb_typeof(pages) = 'object'),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  updated_at timestamptz(3) NOT NULL DEFAULT now()
);
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-role" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-staff-role" (
  staff_id uuid NOT NULL REFERENCES "zz-staff"(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES "zz-role"(id) ON DELETE RESTRICT,
  PRIMARY KEY(staff_id,role_id)
);
CREATE INDEX ON "zz-staff-role"(role_id);

CREATE TABLE "zz-admin-session" (
  digest char(64) PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES "zz-staff"(id) ON DELETE CASCADE,
  expires_at timestamptz(3) NOT NULL
);
CREATE INDEX ON "zz-admin-session"(staff_id);
CREATE INDEX ON "zz-admin-session"(expires_at);

-- A staff-posted job must not create a recruiter identity or grant access to company data.
ALTER TABLE "zz-job" ADD COLUMN staff_publisher_id uuid REFERENCES "zz-staff"(id),
  ALTER COLUMN publisher_id DROP NOT NULL,
  ADD CONSTRAINT job_has_one_publisher CHECK (num_nonnulls(publisher_id,staff_publisher_id) = 1),
  ADD CONSTRAINT "zz-job_company_id_fkey" FOREIGN KEY (company_id) REFERENCES "zz-company"(id) ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "zz-role" (name,pages) VALUES
 ('招聘运营','{"overview":"read","jobs":"manage","companies":"manage","categories":"manage","benefits":"manage","areas":"manage"}'),
 ('企业专员','{"overview":"read","companies":"manage","jobs":"read"}'),
 ('只读观察员','{"overview":"read","companies":"read","jobs":"read","categories":"read","benefits":"read","areas":"read"}');

DO $$
DECLARE
  initial_hash text := btrim(pg_read_file('/run/secrets/admin_initial_hash'));
  db_secret text := btrim(pg_read_file('/run/secrets/admin_db_password'));
  uid uuid;
BEGIN
  IF length(db_secret) < 32 OR length(initial_hash) < 90 THEN
    RAISE EXCEPTION 'Missing admin credentials';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='zz_admin_api') THEN
    EXECUTE format('CREATE ROLE zz_admin_api LOGIN PASSWORD %L',db_secret);
  END IF;
  INSERT INTO "zz-user"(nickname) VALUES ('超级管理员') RETURNING id INTO uid;
  INSERT INTO "zz-staff"(user_id,role,login,password_hash) VALUES (uid,'super_admin','admin',initial_hash);
END;
$$;
GRANT USAGE ON SCHEMA public TO zz_admin_api;
GRANT SELECT ON "zz-city" TO zz_admin_api;
GRANT SELECT(id,nickname,state,last_login_at), INSERT(nickname), UPDATE(nickname,last_login_at)
  ON "zz-user" TO zz_admin_api;
GRANT SELECT,INSERT,UPDATE ON "zz-staff","zz-role","zz-company","zz-job","zz-job-category","zz-benefit","zz-area" TO zz_admin_api;
GRANT SELECT,INSERT,DELETE ON "zz-staff-role","zz-admin-session","zz-job-benefit" TO zz_admin_api;
GRANT SELECT,INSERT ON "zz-audit-log" TO zz_admin_api;
COMMIT;
