-- No test identities or course data are imported.
CREATE TABLE "zz-member" (
  user_id uuid PRIMARY KEY REFERENCES "zz-user"(id),
  login varchar(20) UNIQUE CHECK (login ~ '^[a-z][a-z0-9_]{2,19}$'),
  phone_key char(64) UNIQUE,
  device_digest char(64),
  device_expires timestamptz,
  phone_suffix varchar(4) CHECK (phone_suffix ~ '^[0-9]{4}$'),
  CHECK (num_nonnulls(phone_key, device_digest, device_expires, phone_suffix) IN (0,4)),
  CHECK (login IS NOT NULL OR phone_suffix IS NOT NULL)
);

CREATE TABLE "zz-member-session" (
  digest char(64) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES "zz-member"(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON "zz-member-session"(expires_at);
CREATE INDEX ON "zz-member-session"(user_id);

CREATE TABLE "zz-login-limit" (
  bucket char(64) PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON "zz-login-limit"(expires_at);

CREATE TABLE "zz-job-contact" (
  job_id uuid PRIMARY KEY REFERENCES "zz-job"(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES "zz-company"(id),
  payload jsonb NOT NULL
);

CREATE TABLE "zz-course" (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title varchar(80) NOT NULL,
  fee integer NOT NULL CHECK (fee BETWEEN 0 AND 999999),
  location varchar(150) NOT NULL,
  schedule varchar(150) NOT NULL,
  summary varchar(1000) NOT NULL
);
CREATE TABLE "zz-enrollment" (
  course_id integer NOT NULL REFERENCES "zz-course"(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES "zz-member"(user_id),
  name varchar(40) NOT NULL,
  contact varchar(11) NOT NULL CHECK (contact ~ '^1[3-9][0-9]{9}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (course_id,user_id)
);

GRANT SELECT(password_hash), INSERT(password_hash), UPDATE(password_hash) ON "zz-user" TO zz_admin_api;
GRANT SELECT, INSERT, UPDATE(login, device_digest, device_expires) ON "zz-member" TO zz_admin_api;
GRANT SELECT, INSERT, DELETE ON "zz-member-session" TO zz_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON "zz-login-limit", "zz-course" TO zz_admin_api;
GRANT SELECT, INSERT, UPDATE ON "zz-job-contact" TO zz_admin_api;
GRANT SELECT, INSERT ON "zz-enrollment" TO zz_admin_api;
