-- 只在测试库执行，成功后回滚全部样例数据。
BEGIN;
DO $$
DECLARE
  city uuid;
  hr uuid;
  seeker uuid;
  company uuid;
  other_company uuid;
  category uuid;
  job uuid;
  resume uuid;
  version_id_1 uuid;
  consent uuid;
  product uuid;
  purchase uuid;
  quota uuid;
  debit uuid;
BEGIN
  SELECT id INTO STRICT city FROM "zz-city" WHERE code = '350100';
  INSERT INTO "zz-user" (nickname) VALUES ('测试招聘人') RETURNING id INTO hr;
  INSERT INTO "zz-user" (nickname) VALUES ('测试求职者') RETURNING id INTO seeker;
  INSERT INTO "zz-company" (name, city_id, state) VALUES ('测试甲', city, 'verified') RETURNING id INTO company;
  INSERT INTO "zz-company" (name, city_id) VALUES ('测试乙', city) RETURNING id INTO other_company;
  INSERT INTO "zz-company-member" (company_id, user_id, role) VALUES (company, hr, 'owner');
  INSERT INTO "zz-job-category" (code, name) VALUES (gen_random_uuid()::text, '测试岗位') RETURNING id INTO category;
  INSERT INTO "zz-job" (company_id, publisher_id, city_id, category_id, title, description, location, state, published_at)
    VALUES (company, hr, city, category, '测试职位', '测试职责', ST_Point(119.30, 26.08, 4326)::geography, 'published', now())
    RETURNING id INTO job;
  IF NOT EXISTS (SELECT FROM "zz-job" WHERE id = job AND ST_DWithin(location, ST_Point(119.30, 26.08, 4326)::geography, 500)) THEN
    RAISE EXCEPTION 'Nearby job lookup failed';
  END IF;
  BEGIN
    UPDATE "zz-job" SET salary_unit = 'month', salary_min = 900000, salary_max = 300000 WHERE id = job;
    RAISE EXCEPTION 'Inverted salary passed';
  EXCEPTION WHEN check_violation THEN NULL; END;

  INSERT INTO "zz-resume" (user_id, title, city_id) VALUES (seeker, '测试简历', city) RETURNING id INTO resume;
  INSERT INTO "zz-resume-version" (resume_id, user_id, version, profile, contact_ciphertext)
    VALUES (resume, seeker, 1, '{}', 'fixture') RETURNING id INTO version_id_1;
  BEGIN
    INSERT INTO "zz-application" (user_id, job_id, company_id, city_id, version_id)
      VALUES (seeker, job, other_company, city, version_id_1);
    RAISE EXCEPTION 'Wrong employer passed';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO "zz-application" (user_id, job_id, company_id, city_id, version_id)
      VALUES (hr, job, company, city, version_id_1);
    RAISE EXCEPTION 'Wrong applicant passed';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  INSERT INTO "zz-application" (user_id, job_id, company_id, city_id, version_id)
    VALUES (seeker, job, company, city, version_id_1);
  BEGIN
    INSERT INTO "zz-application" (user_id, job_id, company_id, city_id, version_id)
      VALUES (seeker, job, company, city, version_id_1);
    RAISE EXCEPTION 'Duplicate application passed';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  INSERT INTO "zz-resume-consent" (version_id, user_id, company_id, policy_version, expires_at)
    VALUES (version_id_1, seeker, company, 'test', now() + interval '1 day') RETURNING id INTO consent;
  INSERT INTO "zz-product" (city_id, sku, name, kind, price, duration_days)
    VALUES (city, gen_random_uuid()::text, '下载包', 'download', 100, 30) RETURNING id INTO product;
  INSERT INTO "zz-order" (order_no, city_id, company_id, buyer_id, product_id, snapshot, amount, state, paid_at)
    VALUES (gen_random_uuid()::text, city, company, hr, product, '{}', 100, 'paid', now()) RETURNING id INTO purchase;
  INSERT INTO "zz-payment" (order_id, attempt_no, provider, provider_ref, amount, state, paid_at)
    VALUES (purchase, gen_random_uuid()::text, 'wechat', gen_random_uuid()::text, 100, 'success', now());
  BEGIN
    INSERT INTO "zz-payment" (order_id, attempt_no, provider, provider_ref, amount, state, paid_at)
      VALUES (purchase, gen_random_uuid()::text, 'wechat', gen_random_uuid()::text, 100, 'success', now());
    RAISE EXCEPTION 'Double payment passed';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO "zz-entitlement" (order_id, company_id, city_id, kind, total, remaining, starts_at, ends_at)
    VALUES (purchase, company, city, 'download', 2, 2, now(), now() + interval '30 days') RETURNING id INTO quota;
  INSERT INTO "zz-benefit-entry" (entitlement_id, company_id, city_id, kind, actor_id, request_no, delta, balance_after)
    VALUES (quota, company, city, 'download', hr, quota::text, -1, 1) RETURNING id INTO debit;
  INSERT INTO "zz-resume-download" (consent_id, company_id, city_id, entry_id) VALUES (consent, company, city, debit);
  INSERT INTO "zz-benefit-entry" (entitlement_id, company_id, city_id, kind, actor_id, request_no, delta, balance_after)
    VALUES (quota, company, city, 'download', hr, quota::text, -1, 0) ON CONFLICT (request_no) DO NOTHING;
  UPDATE "zz-resume-consent" SET revoked_at = clock_timestamp() WHERE id = consent;
  BEGIN
    INSERT INTO "zz-benefit-entry" (entitlement_id, company_id, city_id, kind, actor_id, request_no, delta, balance_after)
      VALUES (quota, company, city, 'download', hr, gen_random_uuid()::text, -1, 0) RETURNING id INTO debit;
    INSERT INTO "zz-resume-download" (consent_id, company_id, city_id, entry_id) VALUES (consent, company, city, debit);
    RAISE EXCEPTION 'Revoked consent passed';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Download requires%' THEN RAISE; END IF;
  END;
  IF (SELECT remaining FROM "zz-entitlement" WHERE id = quota) <> 1 THEN
    RAISE EXCEPTION 'Incorrect balance after retry or rollback';
  END IF;
END;
$$;
ROLLBACK;
