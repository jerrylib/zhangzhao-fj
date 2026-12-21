-- 福州招聘平台初始基线。仅用于空库，需 PostgreSQL 15+ 与 PostGIS 3。

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE FUNCTION "zz-touch"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

-- 城市与账号

CREATE TABLE "zz-city" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "code" varchar(6) NOT NULL,
  "slug" varchar(40) NOT NULL,
  "name" varchar(60) NOT NULL,
  "province" varchar(60) NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-city_code_key" UNIQUE ("code"),
  CONSTRAINT "zz-city_slug_key" UNIQUE ("slug")
);
COMMENT ON TABLE "zz-city" IS '城市站点';
COMMENT ON COLUMN "zz-city"."code" IS '行政区划代码';
COMMENT ON COLUMN "zz-city"."slug" IS '站点路径';
COMMENT ON COLUMN "zz-city"."name" IS '城市名称';
COMMENT ON COLUMN "zz-city"."province" IS '所属省份';
COMMENT ON COLUMN "zz-city"."enabled" IS '是否开放';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-city" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-area" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "city_id" uuid NOT NULL,
  "parent_id" uuid,
  "code" varchar(12) NOT NULL,
  "name" varchar(80) NOT NULL,
  "level" varchar(32) NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-area_city_id_id_key" UNIQUE ("city_id", "id"),
  CONSTRAINT "zz-area_city_id_code_key" UNIQUE ("city_id", "code"),
  CONSTRAINT "zz-area_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-area_city_id_parent_id_fkey" FOREIGN KEY ("city_id", "parent_id") REFERENCES "zz-area" ("city_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (level IN ('district', 'town')),
  CHECK ((level = 'district') = (parent_id IS NULL)),
  CHECK (parent_id IS DISTINCT FROM id)
);
COMMENT ON TABLE "zz-area" IS '区县与街道';
COMMENT ON COLUMN "zz-area"."city_id" IS '所属城市';
COMMENT ON COLUMN "zz-area"."parent_id" IS '上级区域';
COMMENT ON COLUMN "zz-area"."code" IS '区划代码';
COMMENT ON COLUMN "zz-area"."name" IS '区域名称';
COMMENT ON COLUMN "zz-area"."level" IS '区县或乡镇街道（district / town）';
CREATE INDEX "zz-area_city_id_parent_id_idx" ON "zz-area" ("city_id", "parent_id");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-area" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-user" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "nickname" varchar(80) NOT NULL,
  "avatar_key" varchar(400),
  "password_hash" text,
  "state" varchar(32) NOT NULL DEFAULT 'active',
  "last_login_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CHECK (state IN ('active', 'blocked', 'closed'))
);
COMMENT ON TABLE "zz-user" IS '统一用户账号';
COMMENT ON COLUMN "zz-user"."nickname" IS '昵称';
COMMENT ON COLUMN "zz-user"."avatar_key" IS '头像对象键';
COMMENT ON COLUMN "zz-user"."password_hash" IS '密码哈希';
COMMENT ON COLUMN "zz-user"."state" IS '账号状态（active / blocked / closed）';
COMMENT ON COLUMN "zz-user"."last_login_at" IS '最后登录时间';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-user" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-identity" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "provider" varchar(32) NOT NULL,
  "scope" varchar(100) NOT NULL,
  "subject_digest" varchar(128) NOT NULL,
  "subject_ciphertext" text NOT NULL,
  "verified_at" timestamptz(3) NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-identity_provider_scope_subject_digest_key" UNIQUE ("provider", "scope", "subject_digest"),
  CONSTRAINT "zz-identity_user_id_provider_scope_key" UNIQUE ("user_id", "provider", "scope"),
  CONSTRAINT "zz-identity_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (provider IN ('phone', 'wechat_openid', 'wechat_unionid')),
  CHECK (provider <> 'phone' OR scope = 'CN'),
  CHECK (length(subject_digest) > 0)
);
COMMENT ON TABLE "zz-identity" IS '手机及微信登录标识';
COMMENT ON COLUMN "zz-identity"."user_id" IS '绑定账号';
COMMENT ON COLUMN "zz-identity"."provider" IS '登录标识类型（phone / wechat_openid / wechat_unionid）';
COMMENT ON COLUMN "zz-identity"."scope" IS '应用或开放平台标识，手机号使用CN';
COMMENT ON COLUMN "zz-identity"."subject_digest" IS '登录标识的带密钥摘要';
COMMENT ON COLUMN "zz-identity"."subject_ciphertext" IS '加密后的原值';
COMMENT ON COLUMN "zz-identity"."verified_at" IS '核验时间';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-identity" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-staff" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "role" varchar(32) NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-staff_user_id_key" UNIQUE ("user_id"),
  CONSTRAINT "zz-staff_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (role IN ('super_admin', 'operator', 'auditor', 'sales', 'support'))
);
COMMENT ON TABLE "zz-staff" IS '后台人员';
COMMENT ON COLUMN "zz-staff"."user_id" IS '关联账号';
COMMENT ON COLUMN "zz-staff"."role" IS '运营角色（super_admin / operator / auditor / sales / support）';
COMMENT ON COLUMN "zz-staff"."enabled" IS '是否启用';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-staff" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-staff-city" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "staff_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-staff-city_staff_id_city_id_key" UNIQUE ("staff_id", "city_id"),
  CONSTRAINT "zz-staff-city_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "zz-staff" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-staff-city_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMENT ON TABLE "zz-staff-city" IS '后台可管理城市';
COMMENT ON COLUMN "zz-staff-city"."staff_id" IS '后台人员';
COMMENT ON COLUMN "zz-staff-city"."city_id" IS '授权城市';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-staff-city" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-audit-log" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "staff_id" uuid NOT NULL,
  "city_id" uuid,
  "action" varchar(80) NOT NULL,
  "target_type" varchar(60) NOT NULL,
  "target_id" uuid NOT NULL,
  "details" jsonb,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-audit-log_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "zz-staff" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-audit-log_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMENT ON TABLE "zz-audit-log" IS '管理操作审计';
COMMENT ON COLUMN "zz-audit-log"."staff_id" IS '操作人';
COMMENT ON COLUMN "zz-audit-log"."city_id" IS '所属站点';
COMMENT ON COLUMN "zz-audit-log"."action" IS '操作类型';
COMMENT ON COLUMN "zz-audit-log"."target_type" IS '业务对象类型';
COMMENT ON COLUMN "zz-audit-log"."target_id" IS '对象主键';
COMMENT ON COLUMN "zz-audit-log"."details" IS '脱敏变更摘要';
CREATE INDEX "zz-audit-log_target_type_target_id_created_at_idx" ON "zz-audit-log" ("target_type", "target_id", "created_at");
CREATE INDEX "zz-audit-log_staff_id_created_at_idx" ON "zz-audit-log" ("staff_id", "created_at");

-- 企业与招聘

CREATE TABLE "zz-company" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "name" varchar(160) NOT NULL,
  "credit_code" varchar(18),
  "city_id" uuid NOT NULL,
  "area_id" uuid,
  "address" varchar(300),
  "industry" varchar(80),
  "size_band" varchar(40),
  "logo_key" varchar(400),
  "intro" text,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-company_credit_code_key" UNIQUE ("credit_code"),
  CONSTRAINT "zz-company_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-company_city_id_area_id_fkey" FOREIGN KEY ("city_id", "area_id") REFERENCES "zz-area" ("city_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('pending', 'verified', 'rejected', 'suspended'))
);
COMMENT ON TABLE "zz-company" IS '企业主体';
COMMENT ON COLUMN "zz-company"."name" IS '企业全称';
COMMENT ON COLUMN "zz-company"."credit_code" IS '统一社会信用代码';
COMMENT ON COLUMN "zz-company"."city_id" IS '企业所在地';
COMMENT ON COLUMN "zz-company"."area_id" IS '区县或街道';
COMMENT ON COLUMN "zz-company"."address" IS '详细地址';
COMMENT ON COLUMN "zz-company"."industry" IS '所属行业';
COMMENT ON COLUMN "zz-company"."size_band" IS '人员规模';
COMMENT ON COLUMN "zz-company"."logo_key" IS '标识对象键';
COMMENT ON COLUMN "zz-company"."intro" IS '企业介绍';
COMMENT ON COLUMN "zz-company"."state" IS '当前认证或停用状态（pending / verified / rejected / suspended）';
CREATE INDEX "zz-company_city_id_state_idx" ON "zz-company" ("city_id", "state");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-company" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-company-member" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "company_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" varchar(32) NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-company-member_company_id_user_id_key" UNIQUE ("company_id", "user_id"),
  CONSTRAINT "zz-company-member_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "zz-company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-company-member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (role IN ('owner', 'manager', 'recruiter'))
);
COMMENT ON TABLE "zz-company-member" IS '企业招聘成员';
COMMENT ON COLUMN "zz-company-member"."company_id" IS '企业';
COMMENT ON COLUMN "zz-company-member"."user_id" IS '成员账号';
COMMENT ON COLUMN "zz-company-member"."role" IS '企业角色（owner / manager / recruiter）';
COMMENT ON COLUMN "zz-company-member"."enabled" IS '是否在职';
CREATE INDEX "zz-company-member_user_id_enabled_idx" ON "zz-company-member" ("user_id", "enabled");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-company-member" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();
CREATE UNIQUE INDEX "zz-company-member_owner" ON "zz-company-member" (company_id) WHERE role = 'owner' AND enabled;

CREATE TABLE "zz-company-review" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "company_id" uuid NOT NULL,
  "submitted_by" uuid NOT NULL,
  "license_key" varchar(400) NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "staff_id" uuid,
  "reason" varchar(500),
  "reviewed_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-company-review_company_id_submitted_by_fkey" FOREIGN KEY ("company_id", "submitted_by") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-company-review_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "zz-staff" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('pending', 'approved', 'rejected')),
  CHECK ((state = 'pending' AND reviewed_at IS NULL AND staff_id IS NULL) OR (state <> 'pending' AND reviewed_at IS NOT NULL AND staff_id IS NOT NULL))
);
COMMENT ON TABLE "zz-company-review" IS '企业认证记录';
COMMENT ON COLUMN "zz-company-review"."company_id" IS '企业';
COMMENT ON COLUMN "zz-company-review"."submitted_by" IS '提交人账号';
COMMENT ON COLUMN "zz-company-review"."license_key" IS '私有营业执照对象键';
COMMENT ON COLUMN "zz-company-review"."state" IS '审核状态（pending / approved / rejected）';
COMMENT ON COLUMN "zz-company-review"."staff_id" IS '审核人员';
COMMENT ON COLUMN "zz-company-review"."reason" IS '审核意见';
COMMENT ON COLUMN "zz-company-review"."reviewed_at" IS '审核时间';
CREATE INDEX "zz-company-review_company_id_created_at_idx" ON "zz-company-review" ("company_id", "created_at");
CREATE INDEX "zz-company-review_state_created_at_idx" ON "zz-company-review" ("state", "created_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-company-review" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();
CREATE UNIQUE INDEX "zz-company-review_pending" ON "zz-company-review" (company_id) WHERE state = 'pending';

CREATE TABLE "zz-job-category" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "parent_id" uuid,
  "code" varchar(50) NOT NULL,
  "name" varchar(80) NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-job-category_code_key" UNIQUE ("code"),
  CONSTRAINT "zz-job-category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "zz-job-category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (parent_id IS DISTINCT FROM id)
);
COMMENT ON TABLE "zz-job-category" IS '多级职位分类';
COMMENT ON COLUMN "zz-job-category"."parent_id" IS '上级分类';
COMMENT ON COLUMN "zz-job-category"."code" IS '唯一分类代码';
COMMENT ON COLUMN "zz-job-category"."name" IS '展示名称';
COMMENT ON COLUMN "zz-job-category"."sort_order" IS '排序';
COMMENT ON COLUMN "zz-job-category"."enabled" IS '是否可选';
CREATE INDEX "zz-job-category_parent_id_sort_order_idx" ON "zz-job-category" ("parent_id", "sort_order");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-job-category" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-job" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "company_id" uuid NOT NULL,
  "publisher_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "area_id" uuid,
  "category_id" uuid NOT NULL,
  "title" varchar(120) NOT NULL,
  "description" text NOT NULL,
  "work_type" varchar(32) NOT NULL DEFAULT 'full_time',
  "education" varchar(40),
  "experience_months" integer,
  "salary_min" integer,
  "salary_max" integer,
  "salary_unit" varchar(32) NOT NULL DEFAULT 'negotiable',
  "address" varchar(300),
  "location" geography(Point,4326),
  "state" varchar(32) NOT NULL DEFAULT 'draft',
  "published_at" timestamptz(3),
  "refreshed_at" timestamptz(3),
  "expires_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-job_id_company_id_city_id_key" UNIQUE ("id", "company_id", "city_id"),
  CONSTRAINT "zz-job_company_id_publisher_id_fkey" FOREIGN KEY ("company_id", "publisher_id") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job_city_id_area_id_fkey" FOREIGN KEY ("city_id", "area_id") REFERENCES "zz-area" ("city_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "zz-job-category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (work_type IN ('full_time', 'part_time', 'intern', 'temporary')),
  CHECK (salary_unit IN ('month', 'day', 'hour', 'piece', 'negotiable')),
  CHECK (state IN ('draft', 'pending', 'published', 'rejected', 'closed', 'suspended')),
  CHECK (experience_months >= 0),
  CHECK ((salary_unit = 'negotiable' AND salary_min IS NULL AND salary_max IS NULL) OR (salary_unit <> 'negotiable' AND salary_min IS NOT NULL AND salary_max IS NOT NULL AND salary_min >= 0 AND salary_max >= salary_min)),
  CHECK (state <> 'published' OR published_at IS NOT NULL),
  CHECK (expires_at > published_at)
);
COMMENT ON TABLE "zz-job" IS '招聘职位';
COMMENT ON COLUMN "zz-job"."company_id" IS '招聘企业';
COMMENT ON COLUMN "zz-job"."publisher_id" IS '发布人账号';
COMMENT ON COLUMN "zz-job"."city_id" IS '工作城市';
COMMENT ON COLUMN "zz-job"."area_id" IS '工作区县或街道';
COMMENT ON COLUMN "zz-job"."category_id" IS '职位类别';
COMMENT ON COLUMN "zz-job"."title" IS '职位名称';
COMMENT ON COLUMN "zz-job"."description" IS '职位要求与职责';
COMMENT ON COLUMN "zz-job"."work_type" IS '工作类型（full_time / part_time / intern / temporary）';
COMMENT ON COLUMN "zz-job"."education" IS '最低学历';
COMMENT ON COLUMN "zz-job"."experience_months" IS '最低工作月数';
COMMENT ON COLUMN "zz-job"."salary_min" IS '最低薪资，分';
COMMENT ON COLUMN "zz-job"."salary_max" IS '最高薪资，分';
COMMENT ON COLUMN "zz-job"."salary_unit" IS '计薪方式（month / day / hour / piece / negotiable）';
COMMENT ON COLUMN "zz-job"."address" IS '工作地址';
COMMENT ON COLUMN "zz-job"."location" IS '工作地点，WGS84';
COMMENT ON COLUMN "zz-job"."state" IS '发布状态（draft / pending / published / rejected / closed / suspended）';
COMMENT ON COLUMN "zz-job"."published_at" IS '首次发布时间';
COMMENT ON COLUMN "zz-job"."refreshed_at" IS '刷新时间';
COMMENT ON COLUMN "zz-job"."expires_at" IS '到期时间';
CREATE INDEX "zz-job_company_id_state_idx" ON "zz-job" ("company_id", "state");
CREATE INDEX "zz-job_city_id_state_published_at_idx" ON "zz-job" ("city_id", "state", "published_at");
CREATE INDEX "zz-job_city_id_category_id_state_published_at_idx" ON "zz-job" ("city_id", "category_id", "state", "published_at");
CREATE INDEX "zz-job_city_id_area_id_state_idx" ON "zz-job" ("city_id", "area_id", "state");
CREATE INDEX "zz-job_category_id_idx" ON "zz-job" ("category_id");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-job" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();
CREATE INDEX "zz-job_location_gist" ON "zz-job" USING gist (location);

CREATE TABLE "zz-job-review" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "job_id" uuid NOT NULL,
  "staff_id" uuid NOT NULL,
  "decision" varchar(32) NOT NULL,
  "reason" varchar(500),
  "snapshot" jsonb NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-job-review_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "zz-job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job-review_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "zz-staff" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (decision IN ('approve', 'reject', 'suspend'))
);
COMMENT ON TABLE "zz-job-review" IS '职位审核记录';
COMMENT ON COLUMN "zz-job-review"."job_id" IS '审核职位';
COMMENT ON COLUMN "zz-job-review"."staff_id" IS '审核人员';
COMMENT ON COLUMN "zz-job-review"."decision" IS '审核决定（approve / reject / suspend）';
COMMENT ON COLUMN "zz-job-review"."reason" IS '审核意见';
COMMENT ON COLUMN "zz-job-review"."snapshot" IS '本次审核的职位内容';
CREATE INDEX "zz-job-review_job_id_created_at_idx" ON "zz-job-review" ("job_id", "created_at");

CREATE TABLE "zz-benefit" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "name" varchar(60) NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-benefit_name_key" UNIQUE ("name")
);
COMMENT ON TABLE "zz-benefit" IS '福利标签';
COMMENT ON COLUMN "zz-benefit"."name" IS '福利名称';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-benefit" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-job-benefit" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "job_id" uuid NOT NULL,
  "benefit_id" uuid NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-job-benefit_job_id_benefit_id_key" UNIQUE ("job_id", "benefit_id"),
  CONSTRAINT "zz-job-benefit_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "zz-job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job-benefit_benefit_id_fkey" FOREIGN KEY ("benefit_id") REFERENCES "zz-benefit" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMENT ON TABLE "zz-job-benefit" IS '职位福利关联';
COMMENT ON COLUMN "zz-job-benefit"."job_id" IS '职位';
COMMENT ON COLUMN "zz-job-benefit"."benefit_id" IS '福利';
CREATE INDEX "zz-job-benefit_benefit_id_job_id_idx" ON "zz-job-benefit" ("benefit_id", "job_id");

CREATE TABLE "zz-favorite" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "job_id" uuid NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-favorite_user_id_job_id_key" UNIQUE ("user_id", "job_id"),
  CONSTRAINT "zz-favorite_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-favorite_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "zz-job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
COMMENT ON TABLE "zz-favorite" IS '收藏职位';
COMMENT ON COLUMN "zz-favorite"."user_id" IS '求职者';
COMMENT ON COLUMN "zz-favorite"."job_id" IS '收藏职位';
CREATE INDEX "zz-favorite_user_id_created_at_idx" ON "zz-favorite" ("user_id", "created_at");

-- 求职与沟通

CREATE TABLE "zz-resume" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "title" varchar(100) NOT NULL,
  "city_id" uuid NOT NULL,
  "category_id" uuid,
  "visibility" varchar(32) NOT NULL DEFAULT 'private',
  "archived_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-resume_id_user_id_key" UNIQUE ("id", "user_id"),
  CONSTRAINT "zz-resume_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-resume_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-resume_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "zz-job-category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (visibility IN ('private', 'searchable'))
);
COMMENT ON TABLE "zz-resume" IS '求职简历';
COMMENT ON COLUMN "zz-resume"."user_id" IS '求职账号';
COMMENT ON COLUMN "zz-resume"."title" IS '简历名称';
COMMENT ON COLUMN "zz-resume"."city_id" IS '意向城市';
COMMENT ON COLUMN "zz-resume"."category_id" IS '意向职位类别';
COMMENT ON COLUMN "zz-resume"."visibility" IS '可见范围（private / searchable）';
COMMENT ON COLUMN "zz-resume"."archived_at" IS '归档时间';
CREATE INDEX "zz-resume_user_id_updated_at_idx" ON "zz-resume" ("user_id", "updated_at");
CREATE INDEX "zz-resume_city_id_category_id_visibility_idx" ON "zz-resume" ("city_id", "category_id", "visibility");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-resume" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-resume-version" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "resume_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "profile" jsonb NOT NULL,
  "contact_ciphertext" text NOT NULL,
  "attachment_key" varchar(400),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-resume-version_resume_id_version_key" UNIQUE ("resume_id", "version"),
  CONSTRAINT "zz-resume-version_id_user_id_key" UNIQUE ("id", "user_id"),
  CONSTRAINT "zz-resume-version_resume_id_user_id_fkey" FOREIGN KEY ("resume_id", "user_id") REFERENCES "zz-resume" ("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (version > 0),
  CHECK (jsonb_typeof(profile) = 'object')
);
COMMENT ON TABLE "zz-resume-version" IS '简历版本';
COMMENT ON COLUMN "zz-resume-version"."resume_id" IS '所属简历';
COMMENT ON COLUMN "zz-resume-version"."user_id" IS '求职账号';
COMMENT ON COLUMN "zz-resume-version"."version" IS '递增版本号';
COMMENT ON COLUMN "zz-resume-version"."profile" IS '脱敏履历，含工作与教育经历、技能、求职意向';
COMMENT ON COLUMN "zz-resume-version"."contact_ciphertext" IS '加密姓名及联系方式';
COMMENT ON COLUMN "zz-resume-version"."attachment_key" IS '私有附件对象键';

CREATE TABLE "zz-application" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "user_id" uuid NOT NULL,
  "job_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "version_id" uuid NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'sent',
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-application_job_id_user_id_key" UNIQUE ("job_id", "user_id"),
  CONSTRAINT "zz-application_id_company_id_key" UNIQUE ("id", "company_id"),
  CONSTRAINT "zz-application_job_id_company_id_city_id_fkey" FOREIGN KEY ("job_id", "company_id", "city_id") REFERENCES "zz-job" ("id", "company_id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-application_version_id_user_id_fkey" FOREIGN KEY ("version_id", "user_id") REFERENCES "zz-resume-version" ("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('sent', 'viewed', 'interview', 'hired', 'rejected', 'withdrawn'))
);
COMMENT ON TABLE "zz-application" IS '简历投递';
COMMENT ON COLUMN "zz-application"."user_id" IS '求职账号';
COMMENT ON COLUMN "zz-application"."job_id" IS '目标职位';
COMMENT ON COLUMN "zz-application"."company_id" IS '目标企业';
COMMENT ON COLUMN "zz-application"."city_id" IS '投递站点';
COMMENT ON COLUMN "zz-application"."version_id" IS '投递时的简历版本';
COMMENT ON COLUMN "zz-application"."state" IS '投递进展（sent / viewed / interview / hired / rejected / withdrawn）';
CREATE INDEX "zz-application_company_id_state_created_at_idx" ON "zz-application" ("company_id", "state", "created_at");
CREATE INDEX "zz-application_user_id_created_at_idx" ON "zz-application" ("user_id", "created_at");
CREATE INDEX "zz-application_version_id_user_id_idx" ON "zz-application" ("version_id", "user_id");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-application" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-application-event" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "application_id" uuid NOT NULL,
  "actor_id" uuid NOT NULL,
  "to_state" varchar(32) NOT NULL,
  "note" varchar(500),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-application-event_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "zz-application" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-application-event_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (to_state IN ('sent', 'viewed', 'interview', 'hired', 'rejected', 'withdrawn'))
);
COMMENT ON TABLE "zz-application-event" IS '投递状态历史';
COMMENT ON COLUMN "zz-application-event"."application_id" IS '对应投递';
COMMENT ON COLUMN "zz-application-event"."actor_id" IS '操作账号';
COMMENT ON COLUMN "zz-application-event"."to_state" IS '变更后状态（sent / viewed / interview / hired / rejected / withdrawn）';
COMMENT ON COLUMN "zz-application-event"."note" IS '备注';
CREATE INDEX "zz-application-event_application_id_created_at_idx" ON "zz-application-event" ("application_id", "created_at");

CREATE TABLE "zz-interview" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "application_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "inviter_id" uuid NOT NULL,
  "starts_at" timestamptz(3) NOT NULL,
  "venue" varchar(300) NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'invited',
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-interview_application_id_company_id_fkey" FOREIGN KEY ("application_id", "company_id") REFERENCES "zz-application" ("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-interview_company_id_inviter_id_fkey" FOREIGN KEY ("company_id", "inviter_id") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('invited', 'accepted', 'declined', 'cancelled', 'completed'))
);
COMMENT ON TABLE "zz-interview" IS '面试邀请';
COMMENT ON COLUMN "zz-interview"."application_id" IS '投递记录';
COMMENT ON COLUMN "zz-interview"."company_id" IS '招聘企业';
COMMENT ON COLUMN "zz-interview"."inviter_id" IS '邀请人账号';
COMMENT ON COLUMN "zz-interview"."starts_at" IS '面试时间';
COMMENT ON COLUMN "zz-interview"."venue" IS '面试地点或线上会议标识';
COMMENT ON COLUMN "zz-interview"."state" IS '面试状态（invited / accepted / declined / cancelled / completed）';
CREATE INDEX "zz-interview_company_id_starts_at_idx" ON "zz-interview" ("company_id", "starts_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-interview" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-conversation" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "job_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "candidate_id" uuid NOT NULL,
  "recruiter_id" uuid NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-conversation_job_id_candidate_id_recruiter_id_key" UNIQUE ("job_id", "candidate_id", "recruiter_id"),
  CONSTRAINT "zz-conversation_job_id_company_id_city_id_fkey" FOREIGN KEY ("job_id", "company_id", "city_id") REFERENCES "zz-job" ("id", "company_id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-conversation_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "zz-user" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-conversation_company_id_recruiter_id_fkey" FOREIGN KEY ("company_id", "recruiter_id") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (candidate_id <> recruiter_id)
);
COMMENT ON TABLE "zz-conversation" IS '职位一对一会话';
COMMENT ON COLUMN "zz-conversation"."job_id" IS '沟通职位';
COMMENT ON COLUMN "zz-conversation"."company_id" IS '企业';
COMMENT ON COLUMN "zz-conversation"."city_id" IS '站点';
COMMENT ON COLUMN "zz-conversation"."candidate_id" IS '求职者';
COMMENT ON COLUMN "zz-conversation"."recruiter_id" IS '招聘人';
CREATE INDEX "zz-conversation_candidate_id_updated_at_idx" ON "zz-conversation" ("candidate_id", "updated_at");
CREATE INDEX "zz-conversation_recruiter_id_updated_at_idx" ON "zz-conversation" ("recruiter_id", "updated_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-conversation" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-message" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "conversation_id" uuid NOT NULL,
  "sender_role" varchar(32) NOT NULL,
  "client_ref" varchar(80) NOT NULL,
  "body" text NOT NULL,
  "read_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-message_conversation_id_sender_role_client_ref_key" UNIQUE ("conversation_id", "sender_role", "client_ref"),
  CONSTRAINT "zz-message_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "zz-conversation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (sender_role IN ('candidate', 'recruiter'))
);
COMMENT ON TABLE "zz-message" IS '会话消息';
COMMENT ON COLUMN "zz-message"."conversation_id" IS '会话';
COMMENT ON COLUMN "zz-message"."sender_role" IS '发送方，对应会话中的账号（candidate / recruiter）';
COMMENT ON COLUMN "zz-message"."client_ref" IS '客户端消息编号';
COMMENT ON COLUMN "zz-message"."body" IS '消息正文';
COMMENT ON COLUMN "zz-message"."read_at" IS '已读时间';
CREATE INDEX "zz-message_conversation_id_created_at_id_idx" ON "zz-message" ("conversation_id", "created_at", "id");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-message" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-resume-consent" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "version_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "policy_version" varchar(40) NOT NULL,
  "expires_at" timestamptz(3) NOT NULL,
  "revoked_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-resume-consent_id_company_id_key" UNIQUE ("id", "company_id"),
  CONSTRAINT "zz-resume-consent_version_id_user_id_fkey" FOREIGN KEY ("version_id", "user_id") REFERENCES "zz-resume-version" ("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-resume-consent_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "zz-company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (expires_at > created_at),
  CHECK (revoked_at >= created_at)
);
COMMENT ON TABLE "zz-resume-consent" IS '企业下载授权';
COMMENT ON COLUMN "zz-resume-consent"."version_id" IS '指定简历版本';
COMMENT ON COLUMN "zz-resume-consent"."user_id" IS '授权求职账号';
COMMENT ON COLUMN "zz-resume-consent"."company_id" IS '被授权企业';
COMMENT ON COLUMN "zz-resume-consent"."policy_version" IS '隐私条款版本';
COMMENT ON COLUMN "zz-resume-consent"."expires_at" IS '授权到期时间';
COMMENT ON COLUMN "zz-resume-consent"."revoked_at" IS '撤回时间';
CREATE INDEX "zz-resume-consent_company_id_version_id_expires_at_idx" ON "zz-resume-consent" ("company_id", "version_id", "expires_at");
CREATE INDEX "zz-resume-consent_version_id_user_id_idx" ON "zz-resume-consent" ("version_id", "user_id");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-resume-consent" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

-- 商品与付费权益

CREATE TABLE "zz-product" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "city_id" uuid NOT NULL,
  "sku" varchar(64) NOT NULL,
  "name" varchar(100) NOT NULL,
  "kind" varchar(32) NOT NULL,
  "price" integer NOT NULL,
  "duration_days" integer NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-product_city_id_sku_key" UNIQUE ("city_id", "sku"),
  CONSTRAINT "zz-product_id_city_id_key" UNIQUE ("id", "city_id"),
  CONSTRAINT "zz-product_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (kind IN ('membership', 'pin', 'download', 'ad')),
  CHECK (price >= 0 AND duration_days > 0)
);
COMMENT ON TABLE "zz-product" IS '城市商品与会员套餐';
COMMENT ON COLUMN "zz-product"."city_id" IS '售卖城市';
COMMENT ON COLUMN "zz-product"."sku" IS '城市内商品代码';
COMMENT ON COLUMN "zz-product"."name" IS '展示名称';
COMMENT ON COLUMN "zz-product"."kind" IS '商品类型（membership / pin / download / ad）';
COMMENT ON COLUMN "zz-product"."price" IS '售价，分';
COMMENT ON COLUMN "zz-product"."duration_days" IS '有效天数';
COMMENT ON COLUMN "zz-product"."enabled" IS '是否上架';
CREATE INDEX "zz-product_city_id_kind_enabled_idx" ON "zz-product" ("city_id", "kind", "enabled");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-product" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-product-benefit" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "product_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL,
  "quantity" integer NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-product-benefit_product_id_kind_key" UNIQUE ("product_id", "kind"),
  CONSTRAINT "zz-product-benefit_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "zz-product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (kind IN ('pin', 'download', 'ad', 'job_slot', 'refresh')),
  CHECK (quantity > 0)
);
COMMENT ON TABLE "zz-product-benefit" IS '商品权益明细';
COMMENT ON COLUMN "zz-product-benefit"."product_id" IS '商品';
COMMENT ON COLUMN "zz-product-benefit"."kind" IS '权益类别（pin / download / ad / job_slot / refresh）';
COMMENT ON COLUMN "zz-product-benefit"."quantity" IS '授予单位数';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-product-benefit" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-order" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "order_no" varchar(64) NOT NULL,
  "city_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "buyer_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "snapshot" jsonb NOT NULL,
  "amount" integer NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "paid_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-order_order_no_key" UNIQUE ("order_no"),
  CONSTRAINT "zz-order_id_company_id_city_id_key" UNIQUE ("id", "company_id", "city_id"),
  CONSTRAINT "zz-order_company_id_buyer_id_fkey" FOREIGN KEY ("company_id", "buyer_id") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-order_product_id_city_id_fkey" FOREIGN KEY ("product_id", "city_id") REFERENCES "zz-product" ("id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('pending', 'paid', 'closed', 'refunding', 'refunded')),
  CHECK (amount >= 0),
  CHECK ((state IN ('paid','refunding','refunded')) = (paid_at IS NOT NULL)),
  CHECK (jsonb_typeof(snapshot) = 'object')
);
COMMENT ON TABLE "zz-order" IS '单商品订单';
COMMENT ON COLUMN "zz-order"."order_no" IS '商户订单号';
COMMENT ON COLUMN "zz-order"."city_id" IS '交易站点';
COMMENT ON COLUMN "zz-order"."company_id" IS '购买企业';
COMMENT ON COLUMN "zz-order"."buyer_id" IS '经办人';
COMMENT ON COLUMN "zz-order"."product_id" IS '所购商品';
COMMENT ON COLUMN "zz-order"."snapshot" IS '下单时商品名、类型、价格、有效期及权益快照';
COMMENT ON COLUMN "zz-order"."amount" IS '应付金额，分';
COMMENT ON COLUMN "zz-order"."state" IS '订单状态（pending / paid / closed / refunding / refunded）';
COMMENT ON COLUMN "zz-order"."paid_at" IS '支付完成时间';
CREATE INDEX "zz-order_company_id_created_at_idx" ON "zz-order" ("company_id", "created_at");
CREATE INDEX "zz-order_city_id_state_created_at_idx" ON "zz-order" ("city_id", "state", "created_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-order" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-payment" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "order_id" uuid NOT NULL,
  "attempt_no" varchar(64) NOT NULL,
  "provider" varchar(32) NOT NULL,
  "provider_ref" varchar(100),
  "amount" integer NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "paid_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-payment_attempt_no_key" UNIQUE ("attempt_no"),
  CONSTRAINT "zz-payment_provider_provider_ref_key" UNIQUE ("provider", "provider_ref"),
  CONSTRAINT "zz-payment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "zz-order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (provider IN ('wechat', 'alipay')),
  CHECK (state IN ('pending', 'success', 'failed', 'closed')),
  CHECK (amount > 0),
  CHECK ((state = 'success') = (paid_at IS NOT NULL)),
  CHECK (state <> 'success' OR provider_ref IS NOT NULL)
);
COMMENT ON TABLE "zz-payment" IS '支付尝试';
COMMENT ON COLUMN "zz-payment"."order_id" IS '订单';
COMMENT ON COLUMN "zz-payment"."attempt_no" IS '商户支付流水号';
COMMENT ON COLUMN "zz-payment"."provider" IS '支付渠道（wechat / alipay）';
COMMENT ON COLUMN "zz-payment"."provider_ref" IS '渠道交易号';
COMMENT ON COLUMN "zz-payment"."amount" IS '交易金额，分';
COMMENT ON COLUMN "zz-payment"."state" IS '支付状态（pending / success / failed / closed）';
COMMENT ON COLUMN "zz-payment"."paid_at" IS '成功时间';
CREATE INDEX "zz-payment_order_id_state_idx" ON "zz-payment" ("order_id", "state");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-payment" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();
CREATE UNIQUE INDEX "zz-payment_one_success" ON "zz-payment" (order_id) WHERE state = 'success';

CREATE TABLE "zz-refund" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "payment_id" uuid NOT NULL,
  "refund_no" varchar(64) NOT NULL,
  "amount" integer NOT NULL,
  "reason" varchar(300) NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "refunded_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-refund_refund_no_key" UNIQUE ("refund_no"),
  CONSTRAINT "zz-refund_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "zz-payment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('pending', 'success', 'failed')),
  CHECK (amount > 0),
  CHECK ((state = 'success') = (refunded_at IS NOT NULL))
);
COMMENT ON TABLE "zz-refund" IS '退款记录';
COMMENT ON COLUMN "zz-refund"."payment_id" IS '原支付流水';
COMMENT ON COLUMN "zz-refund"."refund_no" IS '商户退款号';
COMMENT ON COLUMN "zz-refund"."amount" IS '退款金额，分';
COMMENT ON COLUMN "zz-refund"."reason" IS '退款原因';
COMMENT ON COLUMN "zz-refund"."state" IS '退款状态（pending / success / failed）';
COMMENT ON COLUMN "zz-refund"."refunded_at" IS '退款成功时间';
CREATE INDEX "zz-refund_payment_id_state_idx" ON "zz-refund" ("payment_id", "state");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-refund" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-membership" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "order_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "starts_at" timestamptz(3) NOT NULL,
  "ends_at" timestamptz(3) NOT NULL,
  "revoked_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-membership_order_id_key" UNIQUE ("order_id"),
  CONSTRAINT "zz-membership_order_id_company_id_city_id_fkey" FOREIGN KEY ("order_id", "company_id", "city_id") REFERENCES "zz-order" ("id", "company_id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (ends_at > starts_at)
);
COMMENT ON TABLE "zz-membership" IS '企业会员期';
COMMENT ON COLUMN "zz-membership"."order_id" IS '来源订单';
COMMENT ON COLUMN "zz-membership"."company_id" IS '会员企业';
COMMENT ON COLUMN "zz-membership"."city_id" IS '权益站点';
COMMENT ON COLUMN "zz-membership"."starts_at" IS '生效时间';
COMMENT ON COLUMN "zz-membership"."ends_at" IS '到期时间';
COMMENT ON COLUMN "zz-membership"."revoked_at" IS '提前终止时间';
CREATE INDEX "zz-membership_company_id_city_id_ends_at_idx" ON "zz-membership" ("company_id", "city_id", "ends_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-membership" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-entitlement" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "order_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL,
  "total" integer NOT NULL,
  "remaining" integer NOT NULL,
  "starts_at" timestamptz(3) NOT NULL,
  "ends_at" timestamptz(3) NOT NULL,
  "revoked_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-entitlement_order_id_kind_key" UNIQUE ("order_id", "kind"),
  CONSTRAINT "zz-entitlement_id_company_id_city_id_kind_key" UNIQUE ("id", "company_id", "city_id", "kind"),
  CONSTRAINT "zz-entitlement_order_id_company_id_city_id_fkey" FOREIGN KEY ("order_id", "company_id", "city_id") REFERENCES "zz-order" ("id", "company_id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (kind IN ('pin', 'download', 'ad', 'job_slot', 'refresh')),
  CHECK (total > 0 AND remaining BETWEEN 0 AND total),
  CHECK (ends_at > starts_at)
);
COMMENT ON TABLE "zz-entitlement" IS '企业权益账户';
COMMENT ON COLUMN "zz-entitlement"."order_id" IS '来源订单';
COMMENT ON COLUMN "zz-entitlement"."company_id" IS '归属企业';
COMMENT ON COLUMN "zz-entitlement"."city_id" IS '适用城市';
COMMENT ON COLUMN "zz-entitlement"."kind" IS '权益类别（pin / download / ad / job_slot / refresh）';
COMMENT ON COLUMN "zz-entitlement"."total" IS '初始额度';
COMMENT ON COLUMN "zz-entitlement"."remaining" IS '剩余额度';
COMMENT ON COLUMN "zz-entitlement"."starts_at" IS '生效时间';
COMMENT ON COLUMN "zz-entitlement"."ends_at" IS '到期时间';
COMMENT ON COLUMN "zz-entitlement"."revoked_at" IS '冻结或作废时间';
CREATE INDEX "zz-entitlement_company_id_city_id_kind_ends_at_idx" ON "zz-entitlement" ("company_id", "city_id", "kind", "ends_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-entitlement" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-benefit-entry" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "entitlement_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL,
  "actor_id" uuid NOT NULL,
  "request_no" varchar(80) NOT NULL,
  "delta" integer NOT NULL,
  "balance_after" integer NOT NULL,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-benefit-entry_request_no_key" UNIQUE ("request_no"),
  CONSTRAINT "zz-benefit-entry_id_company_id_city_id_kind_key" UNIQUE ("id", "company_id", "city_id", "kind"),
  CONSTRAINT "zz-benefit-entry_entitlement_id_company_id_city_id_kind_fkey" FOREIGN KEY ("entitlement_id", "company_id", "city_id", "kind") REFERENCES "zz-entitlement" ("id", "company_id", "city_id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-benefit-entry_company_id_actor_id_fkey" FOREIGN KEY ("company_id", "actor_id") REFERENCES "zz-company-member" ("company_id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (delta <> 0 AND balance_after >= 0)
);
COMMENT ON TABLE "zz-benefit-entry" IS '权益扣减与返还流水';
COMMENT ON COLUMN "zz-benefit-entry"."entitlement_id" IS '权益账户';
COMMENT ON COLUMN "zz-benefit-entry"."company_id" IS '归属企业';
COMMENT ON COLUMN "zz-benefit-entry"."city_id" IS '所属城市';
COMMENT ON COLUMN "zz-benefit-entry"."kind" IS '对应权益类别';
COMMENT ON COLUMN "zz-benefit-entry"."actor_id" IS '经办账号';
COMMENT ON COLUMN "zz-benefit-entry"."request_no" IS '操作幂等号';
COMMENT ON COLUMN "zz-benefit-entry"."delta" IS '消耗为负，返还为正';
COMMENT ON COLUMN "zz-benefit-entry"."balance_after" IS '本次操作后余额';
CREATE INDEX "zz-benefit-entry_entitlement_id_created_at_idx" ON "zz-benefit-entry" ("entitlement_id", "created_at");

CREATE TABLE "zz-resume-download" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "consent_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "entry_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL DEFAULT 'download',
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-resume-download_entry_id_key" UNIQUE ("entry_id"),
  CONSTRAINT "zz-resume-download_consent_id_company_id_fkey" FOREIGN KEY ("consent_id", "company_id") REFERENCES "zz-resume-consent" ("id", "company_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-resume-download_entry_id_company_id_city_id_kind_fkey" FOREIGN KEY ("entry_id", "company_id", "city_id", "kind") REFERENCES "zz-benefit-entry" ("id", "company_id", "city_id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (kind = 'download')
);
COMMENT ON TABLE "zz-resume-download" IS '简历下载凭证';
COMMENT ON COLUMN "zz-resume-download"."consent_id" IS '求职者授权记录';
COMMENT ON COLUMN "zz-resume-download"."company_id" IS '下载企业';
COMMENT ON COLUMN "zz-resume-download"."city_id" IS '使用权益的城市';
COMMENT ON COLUMN "zz-resume-download"."entry_id" IS '权益扣减流水';
COMMENT ON COLUMN "zz-resume-download"."kind" IS '权益类别';
CREATE INDEX "zz-resume-download_consent_id_created_at_idx" ON "zz-resume-download" ("consent_id", "created_at");

CREATE TABLE "zz-job-pin" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "job_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "entry_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL DEFAULT 'pin',
  "starts_at" timestamptz(3) NOT NULL,
  "ends_at" timestamptz(3) NOT NULL,
  "cancelled_at" timestamptz(3),
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-job-pin_entry_id_key" UNIQUE ("entry_id"),
  CONSTRAINT "zz-job-pin_job_id_company_id_city_id_fkey" FOREIGN KEY ("job_id", "company_id", "city_id") REFERENCES "zz-job" ("id", "company_id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-job-pin_entry_id_company_id_city_id_kind_fkey" FOREIGN KEY ("entry_id", "company_id", "city_id", "kind") REFERENCES "zz-benefit-entry" ("id", "company_id", "city_id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (ends_at > starts_at AND kind = 'pin')
);
COMMENT ON TABLE "zz-job-pin" IS '职位置顶排期';
COMMENT ON COLUMN "zz-job-pin"."job_id" IS '职位';
COMMENT ON COLUMN "zz-job-pin"."company_id" IS '购买企业';
COMMENT ON COLUMN "zz-job-pin"."city_id" IS '投放城市';
COMMENT ON COLUMN "zz-job-pin"."entry_id" IS '权益扣减流水';
COMMENT ON COLUMN "zz-job-pin"."kind" IS '权益类别';
COMMENT ON COLUMN "zz-job-pin"."starts_at" IS '开始时间';
COMMENT ON COLUMN "zz-job-pin"."ends_at" IS '结束时间';
COMMENT ON COLUMN "zz-job-pin"."cancelled_at" IS '取消时间';
CREATE INDEX "zz-job-pin_city_id_starts_at_ends_at_idx" ON "zz-job-pin" ("city_id", "starts_at", "ends_at");
CREATE INDEX "zz-job-pin_job_id_ends_at_idx" ON "zz-job-pin" ("job_id", "ends_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-job-pin" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-ad-slot" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "city_id" uuid NOT NULL,
  "channel" varchar(32) NOT NULL,
  "code" varchar(60) NOT NULL,
  "name" varchar(100) NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-ad-slot_city_id_channel_code_key" UNIQUE ("city_id", "channel", "code"),
  CONSTRAINT "zz-ad-slot_id_city_id_key" UNIQUE ("id", "city_id"),
  CONSTRAINT "zz-ad-slot_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "zz-city" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (channel IN ('pc', 'wap', 'mini'))
);
COMMENT ON TABLE "zz-ad-slot" IS '城市广告位';
COMMENT ON COLUMN "zz-ad-slot"."city_id" IS '站点';
COMMENT ON COLUMN "zz-ad-slot"."channel" IS '渠道（pc / wap / mini）';
COMMENT ON COLUMN "zz-ad-slot"."code" IS '版位代码';
COMMENT ON COLUMN "zz-ad-slot"."name" IS '版位名称';
COMMENT ON COLUMN "zz-ad-slot"."enabled" IS '是否启用';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-ad-slot" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-ad-campaign" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "slot_id" uuid NOT NULL,
  "city_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "entry_id" uuid NOT NULL,
  "kind" varchar(32) NOT NULL DEFAULT 'ad',
  "title" varchar(120) NOT NULL,
  "media_key" varchar(400) NOT NULL,
  "target_url" varchar(1000) NOT NULL,
  "starts_at" timestamptz(3) NOT NULL,
  "ends_at" timestamptz(3) NOT NULL,
  "state" varchar(32) NOT NULL DEFAULT 'pending',
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-ad-campaign_entry_id_key" UNIQUE ("entry_id"),
  CONSTRAINT "zz-ad-campaign_slot_id_city_id_fkey" FOREIGN KEY ("slot_id", "city_id") REFERENCES "zz-ad-slot" ("id", "city_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "zz-ad-campaign_entry_id_company_id_city_id_kind_fkey" FOREIGN KEY ("entry_id", "company_id", "city_id", "kind") REFERENCES "zz-benefit-entry" ("id", "company_id", "city_id", "kind") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (state IN ('pending', 'approved', 'rejected', 'paused')),
  CHECK (ends_at > starts_at AND kind = 'ad')
);
COMMENT ON TABLE "zz-ad-campaign" IS '广告投放计划';
COMMENT ON COLUMN "zz-ad-campaign"."slot_id" IS '广告位';
COMMENT ON COLUMN "zz-ad-campaign"."city_id" IS '投放城市';
COMMENT ON COLUMN "zz-ad-campaign"."company_id" IS '广告主';
COMMENT ON COLUMN "zz-ad-campaign"."entry_id" IS '权益扣减流水';
COMMENT ON COLUMN "zz-ad-campaign"."kind" IS '权益类别';
COMMENT ON COLUMN "zz-ad-campaign"."title" IS '广告标题';
COMMENT ON COLUMN "zz-ad-campaign"."media_key" IS '素材对象键';
COMMENT ON COLUMN "zz-ad-campaign"."target_url" IS '跳转链接';
COMMENT ON COLUMN "zz-ad-campaign"."starts_at" IS '投放开始时间';
COMMENT ON COLUMN "zz-ad-campaign"."ends_at" IS '投放结束时间';
COMMENT ON COLUMN "zz-ad-campaign"."state" IS '投放审核状态（pending / approved / rejected / paused）';
CREATE INDEX "zz-ad-campaign_slot_id_state_starts_at_ends_at_idx" ON "zz-ad-campaign" ("slot_id", "state", "starts_at", "ends_at");
CREATE INDEX "zz-ad-campaign_company_id_created_at_idx" ON "zz-ad-campaign" ("company_id", "created_at");
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-ad-campaign" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

CREATE TABLE "zz-ad-daily" (
  "id" uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "campaign_id" uuid NOT NULL,
  "stat_date" date NOT NULL,
  "impressions" integer NOT NULL DEFAULT 0,
  "clicks" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz(3) NOT NULL DEFAULT now(),
  "updated_at" timestamptz(3) NOT NULL DEFAULT now(),
  CONSTRAINT "zz-ad-daily_campaign_id_stat_date_key" UNIQUE ("campaign_id", "stat_date"),
  CONSTRAINT "zz-ad-daily_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "zz-ad-campaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (impressions >= 0 AND clicks >= 0)
);
COMMENT ON TABLE "zz-ad-daily" IS '广告每日统计';
COMMENT ON COLUMN "zz-ad-daily"."campaign_id" IS '广告计划';
COMMENT ON COLUMN "zz-ad-daily"."stat_date" IS '福州时区日期';
COMMENT ON COLUMN "zz-ad-daily"."impressions" IS '展示数';
COMMENT ON COLUMN "zz-ad-daily"."clicks" IS '点击数';
CREATE TRIGGER touch_updated_at BEFORE UPDATE ON "zz-ad-daily" FOR EACH ROW EXECUTE FUNCTION "zz-touch"();

-- 先锁定有效权益并扣减。重复请求、透支或错误余额会使整个写入回滚。
-- AFTER INSERT 也确保 ON CONFLICT DO NOTHING 不会误扣。
CREATE FUNCTION "zz-apply-entry"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "zz-entitlement"
     SET remaining = remaining + NEW.delta
   WHERE id = NEW.entitlement_id
     AND remaining + NEW.delta = NEW.balance_after
     AND remaining + NEW.delta BETWEEN 0 AND total
     AND revoked_at IS NULL
     AND starts_at <= statement_timestamp() AND ends_at > statement_timestamp();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inactive entitlement, insufficient quota or stale balance' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER apply_entry AFTER INSERT ON "zz-benefit-entry"
  FOR EACH ROW EXECUTE FUNCTION "zz-apply-entry"();

CREATE FUNCTION "zz-check-download"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1
    FROM "zz-resume-consent" c
    JOIN "zz-resume-version" v ON v.id = c.version_id
    JOIN "zz-resume" r ON r.id = v.resume_id
    JOIN "zz-benefit-entry" e ON e.id = NEW.entry_id AND e.company_id = c.company_id
    JOIN "zz-company-member" m ON m.company_id = e.company_id AND m.user_id = e.actor_id
    JOIN "zz-company" co ON co.id = m.company_id
    JOIN "zz-user" u ON u.id = m.user_id
    JOIN "zz-entitlement" a ON a.id = e.entitlement_id
   WHERE c.id = NEW.consent_id AND c.company_id = NEW.company_id
     AND c.revoked_at IS NULL AND c.expires_at > statement_timestamp()
     AND r.archived_at IS NULL AND r.city_id = NEW.city_id
     AND e.delta = -1 AND m.enabled AND u.state = 'active' AND co.state = 'verified'
     AND a.revoked_at IS NULL AND a.starts_at <= statement_timestamp() AND a.ends_at > statement_timestamp()
   FOR SHARE OF c, r, e, m, co, u, a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Download requires active consent, verified employer and valid debit' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER check_download BEFORE INSERT ON "zz-resume-download"
  FOR EACH ROW EXECUTE FUNCTION "zz-check-download"();

COMMIT;
