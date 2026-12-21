-- Public recruitment queries only. No access to identities, contact data or company documents.
BEGIN;
GRANT SELECT (id, city_id, name, parent_id, level) ON "zz-area" TO zz_api;
GRANT SELECT (id, name, enabled, sort_order) ON "zz-job-category" TO zz_api;
GRANT SELECT (id, name, state, industry, size_band, intro) ON "zz-company" TO zz_api;
GRANT SELECT (id, title, company_id, city_id, category_id, area_id, state, work_type,
  salary_min, salary_max, salary_unit, experience_months, education, description,
  published_at, refreshed_at, expires_at) ON "zz-job" TO zz_api;
GRANT SELECT (job_id, starts_at, ends_at, cancelled_at) ON "zz-job-pin" TO zz_api;
GRANT SELECT (job_id, benefit_id) ON "zz-job-benefit" TO zz_api;
GRANT SELECT (id, name) ON "zz-benefit" TO zz_api;
COMMIT;
