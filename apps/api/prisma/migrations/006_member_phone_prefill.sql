-- Only a verified number can be retained for the member's enrollment form.
ALTER TABLE "zz-member" ADD COLUMN phone_ciphertext bytea
  CHECK (phone_ciphertext IS NULL OR sms_key IS NOT NULL);
ALTER TABLE "zz-member-code" ADD COLUMN phone_ciphertext bytea;
GRANT UPDATE(phone_ciphertext) ON "zz-member" TO zz_admin_api;
