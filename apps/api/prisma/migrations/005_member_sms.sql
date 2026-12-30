-- Keep legacy, unverified phone aliases separate from SMS identities.
ALTER TABLE "zz-member"
  ADD COLUMN sms_key char(64) UNIQUE,
  DROP CONSTRAINT "zz-member_check",
  ADD CONSTRAINT member_phone_fields CHECK (
    (sms_key IS NULL AND num_nonnulls(phone_key, device_digest, device_expires, phone_suffix) IN (0,4))
    OR (sms_key IS NOT NULL AND phone_suffix IS NOT NULL AND login IS NOT NULL
        AND num_nonnulls(phone_key, device_digest, device_expires) = 0)
  );

CREATE TABLE "zz-member-code" (
  phone_key char(64) PRIMARY KEY,
  phone_suffix varchar(4) NOT NULL,
  code_digest char(64),
  setup_digest char(64) UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  -- Retain the send timestamp after successful login for the resend cooldown.
  CHECK (num_nonnulls(code_digest, setup_digest) <= 1)
);
CREATE INDEX ON "zz-member-code"(expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON "zz-member-code" TO zz_admin_api;
