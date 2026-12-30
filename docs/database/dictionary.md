# 字段字典

下表使用 PostgreSQL 物理名称。初始基线中的表都有 UUID 主键 `id` 和创建时间 `created_at`。标为「可更新」的表另有 `updated_at`，由数据库自动维护。时间均为带时区时间，金额默认以人民币分为单位，培训费用以元为单位。

字段名后的 `?` 表示可以为空。外键按列顺序对应，默认禁止删除被引用的记录。索引和检查条件见 [SQL 基线](../../apps/api/prisma/001_init.sql)。

## 城市与账号

### zz-city · 城市站点

可更新，Prisma 模型为 `City`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `code` | varchar(6) | — | 行政区划代码 |
| `slug` | varchar(40) | — | 站点路径 |
| `name` | varchar(60) | — | 城市名称 |
| `province` | varchar(60) | — | 所属省份 |
| `enabled` | boolean | `false` | 是否开放 |

唯一约束包括 `(code)`、`(slug)`。

### zz-area · 区县与街道

可更新，Prisma 模型为 `Area`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `city_id` | uuid | — | 所属城市 |
| `parent_id?` | uuid | — | 上级区域 |
| `code` | varchar(12) | — | 区划代码 |
| `name` | varchar(80) | — | 区域名称 |
| `level` | varchar(32) | — | 区县或乡镇街道（district / town） |

唯一约束包括 `(city_id, id)`、`(city_id, code)`。

- `(city_id)` → `zz-city(id)`
- `(city_id, parent_id)` → `zz-area(city_id, id)`

### zz-user · 统一用户账号

可更新，Prisma 模型为 `User`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `nickname` | varchar(80) | — | 昵称 |
| `avatar_key?` | varchar(400) | — | 头像对象键 |
| `password_hash?` | text | — | 密码哈希 |
| `state` | varchar(32) | `'active'` | 账号状态（active / blocked / closed） |
| `last_login_at?` | timestamptz(3) | — | 最后登录时间 |

### zz-identity · 手机及微信登录标识

可更新，Prisma 模型为 `Identity`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `user_id` | uuid | — | 绑定账号 |
| `provider` | varchar(32) | — | 登录标识类型（phone / wechat_openid / wechat_unionid） |
| `scope` | varchar(100) | — | 应用或开放平台标识，手机号使用CN |
| `subject_digest` | varchar(128) | — | 登录标识的带密钥摘要 |
| `subject_ciphertext` | text | — | 加密后的原值 |
| `verified_at` | timestamptz(3) | — | 核验时间 |

唯一约束包括 `(provider, scope, subject_digest)`、`(user_id, provider, scope)`。

- `(user_id)` → `zz-user(id)`

### zz-staff · 后台人员

后台迁移增加可空的唯一登录名 `login` 和独立的 `password_hash`，两者同时存在或同时为空。保留原 role 标识受保护的超级管理员，普通账号的权限以角色关联和页面配置为准。

管理后台另有三张表，后两张不使用公共 UUID 主键及时间列。

- `zz-role` 使用唯一名称 name、JSONB 页面权限 pages 和启用标志 enabled。页面可取 read 或 manage，缺少该项时无权访问。
- `zz-staff-role` 以 staff_id、role_id 联合主键关联管理员和角色。
- `zz-admin-session` 以 digest 为主键，只保存随机会话令牌的摘要、staff_id 和 expires_at。

可更新，Prisma 模型为 `Staff`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `user_id` | uuid | — | 关联账号 |
| `role` | varchar(32) | — | 运营角色（super_admin / operator / auditor / sales / support） |
| `enabled` | boolean | `true` | 是否启用 |

唯一约束包括 `(user_id)`。

- `(user_id)` → `zz-user(id)`

### zz-staff-city · 后台可管理城市

可更新，Prisma 模型为 `StaffCity`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `staff_id` | uuid | — | 后台人员 |
| `city_id` | uuid | — | 授权城市 |

唯一约束包括 `(staff_id, city_id)`。

- `(staff_id)` → `zz-staff(id)`
- `(city_id)` → `zz-city(id)`

### zz-audit-log · 管理操作审计

无更新时间字段，Prisma 模型为 `AuditLog`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `staff_id` | uuid | — | 操作人 |
| `city_id?` | uuid | — | 所属站点 |
| `action` | varchar(80) | — | 操作类型 |
| `target_type` | varchar(60) | — | 业务对象类型 |
| `target_id` | uuid | — | 对象主键 |
| `details?` | jsonb | — | 脱敏变更摘要 |

- `(staff_id)` → `zz-staff(id)`
- `(city_id)` → `zz-city(id)`

## 企业与招聘

### zz-company · 企业主体

可更新，Prisma 模型为 `Company`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `name` | varchar(160) | — | 企业全称 |
| `credit_code?` | varchar(18) | — | 统一社会信用代码 |
| `city_id` | uuid | — | 企业所在地 |
| `area_id?` | uuid | — | 区县或街道 |
| `address?` | varchar(300) | — | 详细地址 |
| `industry?` | varchar(80) | — | 所属行业 |
| `size_band?` | varchar(40) | — | 人员规模 |
| `logo_key?` | varchar(400) | — | 标识对象键 |
| `intro?` | text | — | 企业介绍 |
| `state` | varchar(32) | `'pending'` | 当前认证或停用状态（pending / verified / rejected / suspended） |

唯一约束包括 `(credit_code)`。

- `(city_id)` → `zz-city(id)`
- `(city_id, area_id)` → `zz-area(city_id, id)`

### zz-company-member · 企业招聘成员

可更新，Prisma 模型为 `CompanyMember`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `company_id` | uuid | — | 企业 |
| `user_id` | uuid | — | 成员账号 |
| `role` | varchar(32) | — | 企业角色（owner / manager / recruiter） |
| `enabled` | boolean | `true` | 是否在职 |

唯一约束包括 `(company_id, user_id)`。

- `(company_id)` → `zz-company(id)`
- `(user_id)` → `zz-user(id)`

### zz-company-review · 企业认证记录

可更新，Prisma 模型为 `CompanyReview`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `company_id` | uuid | — | 企业 |
| `submitted_by` | uuid | — | 提交人账号 |
| `license_key` | varchar(400) | — | 私有营业执照对象键 |
| `state` | varchar(32) | `'pending'` | 审核状态（pending / approved / rejected） |
| `staff_id?` | uuid | — | 审核人员 |
| `reason?` | varchar(500) | — | 审核意见 |
| `reviewed_at?` | timestamptz(3) | — | 审核时间 |

- `(company_id, submitted_by)` → `zz-company-member(company_id, user_id)`
- `(staff_id)` → `zz-staff(id)`

### zz-job-category · 多级职位分类

可更新，Prisma 模型为 `JobCategory`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `parent_id?` | uuid | — | 上级分类 |
| `code` | varchar(50) | — | 唯一分类代码 |
| `name` | varchar(80) | — | 展示名称 |
| `sort_order` | integer | `0` | 排序 |
| `enabled` | boolean | `true` | 是否可选 |

唯一约束包括 `(code)`。

- `(parent_id)` → `zz-job-category(id)`

### zz-job · 招聘职位

可更新，Prisma 模型为 `Job`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `company_id` | uuid | — | 招聘企业 |
| `publisher_id?` | uuid | — | 企业成员发布人账号 |
| `staff_publisher_id?` | uuid | — | 后台代发人员，两个发布人字段必须且只能填一个 |
| `city_id` | uuid | — | 工作城市 |
| `area_id?` | uuid | — | 工作区县或街道 |
| `category_id` | uuid | — | 职位类别 |
| `title` | varchar(120) | — | 职位名称 |
| `description` | text | — | 职位要求与职责 |
| `work_type` | varchar(32) | `'full_time'` | 工作类型（full_time / part_time / intern / temporary） |
| `education?` | varchar(40) | — | 最低学历 |
| `experience_months?` | integer | — | 最低工作月数 |
| `salary_min?` | integer | — | 最低薪资，分 |
| `salary_max?` | integer | — | 最高薪资，分 |
| `salary_unit` | varchar(32) | `'negotiable'` | 计薪方式（month / day / hour / piece / negotiable） |
| `address?` | varchar(300) | — | 工作地址 |
| `location?` | geography(Point,4326) | — | 工作地点，WGS84 |
| `state` | varchar(32) | `'draft'` | 发布状态（draft / pending / published / rejected / closed / suspended） |
| `published_at?` | timestamptz(3) | — | 首次发布时间 |
| `refreshed_at?` | timestamptz(3) | — | 刷新时间 |
| `expires_at?` | timestamptz(3) | — | 到期时间 |

唯一约束包括 `(id, company_id, city_id)`。

- `(company_id, publisher_id)` → `zz-company-member(company_id, user_id)`
- `(city_id)` → `zz-city(id)`
- `(city_id, area_id)` → `zz-area(city_id, id)`
- `(category_id)` → `zz-job-category(id)`

### zz-job-review · 职位审核记录

无更新时间字段，Prisma 模型为 `JobReview`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `job_id` | uuid | — | 审核职位 |
| `staff_id` | uuid | — | 审核人员 |
| `decision` | varchar(32) | — | 审核决定（approve / reject / suspend） |
| `reason?` | varchar(500) | — | 审核意见 |
| `snapshot` | jsonb | — | 本次审核的职位内容 |

- `(job_id)` → `zz-job(id)`
- `(staff_id)` → `zz-staff(id)`

### zz-benefit · 福利标签

可更新，Prisma 模型为 `Benefit`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `name` | varchar(60) | — | 福利名称 |

唯一约束包括 `(name)`。

### zz-job-benefit · 职位福利关联

无更新时间字段，Prisma 模型为 `JobBenefit`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `job_id` | uuid | — | 职位 |
| `benefit_id` | uuid | — | 福利 |

唯一约束包括 `(job_id, benefit_id)`。

- `(job_id)` → `zz-job(id)`
- `(benefit_id)` → `zz-benefit(id)`

### zz-favorite · 收藏职位

无更新时间字段，Prisma 模型为 `Favorite`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `user_id` | uuid | — | 求职者 |
| `job_id` | uuid | — | 收藏职位 |

唯一约束包括 `(user_id, job_id)`。

- `(user_id)` → `zz-user(id)`
- `(job_id)` → `zz-job(id)`

## 求职与沟通

### zz-resume · 求职简历

可更新，Prisma 模型为 `Resume`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `user_id` | uuid | — | 求职账号 |
| `title` | varchar(100) | — | 简历名称 |
| `city_id` | uuid | — | 意向城市 |
| `category_id?` | uuid | — | 意向职位类别 |
| `visibility` | varchar(32) | `'private'` | 可见范围（private / searchable） |
| `archived_at?` | timestamptz(3) | — | 归档时间 |

唯一约束包括 `(id, user_id)`。

- `(user_id)` → `zz-user(id)`
- `(city_id)` → `zz-city(id)`
- `(category_id)` → `zz-job-category(id)`

### zz-resume-version · 简历版本

无更新时间字段，Prisma 模型为 `ResumeVersion`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `resume_id` | uuid | — | 所属简历 |
| `user_id` | uuid | — | 求职账号 |
| `version` | integer | — | 递增版本号 |
| `profile` | jsonb | — | 脱敏履历，含工作与教育经历、技能、求职意向 |
| `contact_ciphertext` | text | — | 加密姓名及联系方式 |
| `attachment_key?` | varchar(400) | — | 私有附件对象键 |

唯一约束包括 `(resume_id, version)`、`(id, user_id)`。

- `(resume_id, user_id)` → `zz-resume(id, user_id)`

### zz-application · 简历投递

可更新，Prisma 模型为 `Application`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `user_id` | uuid | — | 求职账号 |
| `job_id` | uuid | — | 目标职位 |
| `company_id` | uuid | — | 目标企业 |
| `city_id` | uuid | — | 投递站点 |
| `version_id` | uuid | — | 投递时的简历版本 |
| `state` | varchar(32) | `'sent'` | 投递进展（sent / viewed / interview / hired / rejected / withdrawn） |

唯一约束包括 `(job_id, user_id)`、`(id, company_id)`。

- `(job_id, company_id, city_id)` → `zz-job(id, company_id, city_id)`
- `(version_id, user_id)` → `zz-resume-version(id, user_id)`

### zz-application-event · 投递状态历史

无更新时间字段，Prisma 模型为 `ApplicationEvent`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `application_id` | uuid | — | 对应投递 |
| `actor_id` | uuid | — | 操作账号 |
| `to_state` | varchar(32) | — | 变更后状态（sent / viewed / interview / hired / rejected / withdrawn） |
| `note?` | varchar(500) | — | 备注 |

- `(application_id)` → `zz-application(id)`
- `(actor_id)` → `zz-user(id)`

### zz-interview · 面试邀请

可更新，Prisma 模型为 `Interview`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `application_id` | uuid | — | 投递记录 |
| `company_id` | uuid | — | 招聘企业 |
| `inviter_id` | uuid | — | 邀请人账号 |
| `starts_at` | timestamptz(3) | — | 面试时间 |
| `venue` | varchar(300) | — | 面试地点或线上会议标识 |
| `state` | varchar(32) | `'invited'` | 面试状态（invited / accepted / declined / cancelled / completed） |

- `(application_id, company_id)` → `zz-application(id, company_id)`
- `(company_id, inviter_id)` → `zz-company-member(company_id, user_id)`

### zz-conversation · 职位一对一会话

可更新，Prisma 模型为 `Conversation`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `job_id` | uuid | — | 沟通职位 |
| `company_id` | uuid | — | 企业 |
| `city_id` | uuid | — | 站点 |
| `candidate_id` | uuid | — | 求职者 |
| `recruiter_id` | uuid | — | 招聘人 |

唯一约束包括 `(job_id, candidate_id, recruiter_id)`。

- `(job_id, company_id, city_id)` → `zz-job(id, company_id, city_id)`
- `(candidate_id)` → `zz-user(id)`
- `(company_id, recruiter_id)` → `zz-company-member(company_id, user_id)`

### zz-message · 会话消息

可更新，Prisma 模型为 `Message`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `conversation_id` | uuid | — | 会话 |
| `sender_role` | varchar(32) | — | 发送方，对应会话中的账号（candidate / recruiter） |
| `client_ref` | varchar(80) | — | 客户端消息编号 |
| `body` | text | — | 消息正文 |
| `read_at?` | timestamptz(3) | — | 已读时间 |

唯一约束包括 `(conversation_id, sender_role, client_ref)`。

- `(conversation_id)` → `zz-conversation(id)`

### zz-resume-consent · 企业下载授权

可更新，Prisma 模型为 `ResumeConsent`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `version_id` | uuid | — | 指定简历版本 |
| `user_id` | uuid | — | 授权求职账号 |
| `company_id` | uuid | — | 被授权企业 |
| `policy_version` | varchar(40) | — | 隐私条款版本 |
| `expires_at` | timestamptz(3) | — | 授权到期时间 |
| `revoked_at?` | timestamptz(3) | — | 撤回时间 |

唯一约束包括 `(id, company_id)`。

- `(version_id, user_id)` → `zz-resume-version(id, user_id)`
- `(company_id)` → `zz-company(id)`

## 商品与付费权益

### zz-product · 城市商品与会员套餐

可更新，Prisma 模型为 `Product`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `city_id` | uuid | — | 售卖城市 |
| `sku` | varchar(64) | — | 城市内商品代码 |
| `name` | varchar(100) | — | 展示名称 |
| `kind` | varchar(32) | — | 商品类型（membership / pin / download / ad） |
| `price` | integer | — | 售价，分 |
| `duration_days` | integer | — | 有效天数 |
| `enabled` | boolean | `false` | 是否上架 |

唯一约束包括 `(city_id, sku)`、`(id, city_id)`。

- `(city_id)` → `zz-city(id)`

### zz-product-benefit · 商品权益明细

可更新，Prisma 模型为 `ProductBenefit`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `product_id` | uuid | — | 商品 |
| `kind` | varchar(32) | — | 权益类别（pin / download / ad / job_slot / refresh） |
| `quantity` | integer | — | 授予单位数 |

唯一约束包括 `(product_id, kind)`。

- `(product_id)` → `zz-product(id)`

### zz-order · 单商品订单

可更新，Prisma 模型为 `Order`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `order_no` | varchar(64) | — | 商户订单号 |
| `city_id` | uuid | — | 交易站点 |
| `company_id` | uuid | — | 购买企业 |
| `buyer_id` | uuid | — | 经办人 |
| `product_id` | uuid | — | 所购商品 |
| `snapshot` | jsonb | — | 下单时商品名、类型、价格、有效期及权益快照 |
| `amount` | integer | — | 应付金额，分 |
| `state` | varchar(32) | `'pending'` | 订单状态（pending / paid / closed / refunding / refunded） |
| `paid_at?` | timestamptz(3) | — | 支付完成时间 |

唯一约束包括 `(order_no)`、`(id, company_id, city_id)`。

- `(company_id, buyer_id)` → `zz-company-member(company_id, user_id)`
- `(product_id, city_id)` → `zz-product(id, city_id)`

### zz-payment · 支付尝试

可更新，Prisma 模型为 `Payment`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `order_id` | uuid | — | 订单 |
| `attempt_no` | varchar(64) | — | 商户支付流水号 |
| `provider` | varchar(32) | — | 支付渠道（wechat / alipay） |
| `provider_ref?` | varchar(100) | — | 渠道交易号 |
| `amount` | integer | — | 交易金额，分 |
| `state` | varchar(32) | `'pending'` | 支付状态（pending / success / failed / closed） |
| `paid_at?` | timestamptz(3) | — | 成功时间 |

唯一约束包括 `(attempt_no)`、`(provider, provider_ref)`。

- `(order_id)` → `zz-order(id)`

### zz-refund · 退款记录

可更新，Prisma 模型为 `Refund`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `payment_id` | uuid | — | 原支付流水 |
| `refund_no` | varchar(64) | — | 商户退款号 |
| `amount` | integer | — | 退款金额，分 |
| `reason` | varchar(300) | — | 退款原因 |
| `state` | varchar(32) | `'pending'` | 退款状态（pending / success / failed） |
| `refunded_at?` | timestamptz(3) | — | 退款成功时间 |

唯一约束包括 `(refund_no)`。

- `(payment_id)` → `zz-payment(id)`

### zz-membership · 企业会员期

可更新，Prisma 模型为 `Membership`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `order_id` | uuid | — | 来源订单 |
| `company_id` | uuid | — | 会员企业 |
| `city_id` | uuid | — | 权益站点 |
| `starts_at` | timestamptz(3) | — | 生效时间 |
| `ends_at` | timestamptz(3) | — | 到期时间 |
| `revoked_at?` | timestamptz(3) | — | 提前终止时间 |

唯一约束包括 `(order_id)`。

- `(order_id, company_id, city_id)` → `zz-order(id, company_id, city_id)`

### zz-entitlement · 企业权益账户

可更新，Prisma 模型为 `Entitlement`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `order_id` | uuid | — | 来源订单 |
| `company_id` | uuid | — | 归属企业 |
| `city_id` | uuid | — | 适用城市 |
| `kind` | varchar(32) | — | 权益类别（pin / download / ad / job_slot / refresh） |
| `total` | integer | — | 初始额度 |
| `remaining` | integer | — | 剩余额度 |
| `starts_at` | timestamptz(3) | — | 生效时间 |
| `ends_at` | timestamptz(3) | — | 到期时间 |
| `revoked_at?` | timestamptz(3) | — | 冻结或作废时间 |

唯一约束包括 `(order_id, kind)`、`(id, company_id, city_id, kind)`。

- `(order_id, company_id, city_id)` → `zz-order(id, company_id, city_id)`

### zz-benefit-entry · 权益扣减与返还流水

无更新时间字段，Prisma 模型为 `BenefitEntry`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `entitlement_id` | uuid | — | 权益账户 |
| `company_id` | uuid | — | 归属企业 |
| `city_id` | uuid | — | 所属城市 |
| `kind` | varchar(32) | — | 对应权益类别 |
| `actor_id` | uuid | — | 经办账号 |
| `request_no` | varchar(80) | — | 操作幂等号 |
| `delta` | integer | — | 消耗为负，返还为正 |
| `balance_after` | integer | — | 本次操作后余额 |

唯一约束包括 `(request_no)`、`(id, company_id, city_id, kind)`。

- `(entitlement_id, company_id, city_id, kind)` → `zz-entitlement(id, company_id, city_id, kind)`
- `(company_id, actor_id)` → `zz-company-member(company_id, user_id)`

### zz-resume-download · 简历下载凭证

无更新时间字段，Prisma 模型为 `ResumeDownload`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `consent_id` | uuid | — | 求职者授权记录 |
| `company_id` | uuid | — | 下载企业 |
| `city_id` | uuid | — | 使用权益的城市 |
| `entry_id` | uuid | — | 权益扣减流水 |
| `kind` | varchar(32) | `'download'` | 权益类别 |

唯一约束包括 `(entry_id)`。

- `(consent_id, company_id)` → `zz-resume-consent(id, company_id)`
- `(entry_id, company_id, city_id, kind)` → `zz-benefit-entry(id, company_id, city_id, kind)`

### zz-job-pin · 职位置顶排期

可更新，Prisma 模型为 `JobPin`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `job_id` | uuid | — | 职位 |
| `company_id` | uuid | — | 购买企业 |
| `city_id` | uuid | — | 投放城市 |
| `entry_id` | uuid | — | 权益扣减流水 |
| `kind` | varchar(32) | `'pin'` | 权益类别 |
| `starts_at` | timestamptz(3) | — | 开始时间 |
| `ends_at` | timestamptz(3) | — | 结束时间 |
| `cancelled_at?` | timestamptz(3) | — | 取消时间 |

唯一约束包括 `(entry_id)`。

- `(job_id, company_id, city_id)` → `zz-job(id, company_id, city_id)`
- `(entry_id, company_id, city_id, kind)` → `zz-benefit-entry(id, company_id, city_id, kind)`

### zz-ad-slot · 城市广告位

可更新，Prisma 模型为 `AdSlot`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `city_id` | uuid | — | 站点 |
| `channel` | varchar(32) | — | 渠道（pc / wap / mini） |
| `code` | varchar(60) | — | 版位代码 |
| `name` | varchar(100) | — | 版位名称 |
| `enabled` | boolean | `true` | 是否启用 |

唯一约束包括 `(city_id, channel, code)`、`(id, city_id)`。

- `(city_id)` → `zz-city(id)`

### zz-ad-campaign · 广告投放计划

可更新，Prisma 模型为 `AdCampaign`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `slot_id` | uuid | — | 广告位 |
| `city_id` | uuid | — | 投放城市 |
| `company_id` | uuid | — | 广告主 |
| `entry_id` | uuid | — | 权益扣减流水 |
| `kind` | varchar(32) | `'ad'` | 权益类别 |
| `title` | varchar(120) | — | 广告标题 |
| `media_key` | varchar(400) | — | 素材对象键 |
| `target_url` | varchar(1000) | — | 跳转链接 |
| `starts_at` | timestamptz(3) | — | 投放开始时间 |
| `ends_at` | timestamptz(3) | — | 投放结束时间 |
| `state` | varchar(32) | `'pending'` | 投放审核状态（pending / approved / rejected / paused） |

唯一约束包括 `(entry_id)`。

- `(slot_id, city_id)` → `zz-ad-slot(id, city_id)`
- `(entry_id, company_id, city_id, kind)` → `zz-benefit-entry(id, company_id, city_id, kind)`

### zz-ad-daily · 广告每日统计

可更新，Prisma 模型为 `AdDaily`。

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `campaign_id` | uuid | — | 广告计划 |
| `stat_date` | date | — | 福州时区日期 |
| `impressions` | integer | `0` | 展示数 |
| `clicks` | integer | `0` | 点击数 |

唯一约束包括 `(campaign_id, stat_date)`。

- `(campaign_id)` → `zz-ad-campaign(id)`

## 会员登录与培训报名（004）

下表中带 `?` 的字段允许为空，完整约束见 [004 迁移](../../apps/api/prisma/migrations/004_members_training.sql)、[005 迁移](../../apps/api/prisma/migrations/005_member_sms.sql)及 [006 迁移](../../apps/api/prisma/migrations/006_member_phone_prefill.sql)。

| 表 | 字段与用途 |
| --- | --- |
| zz-member | user_id uuid 主键关联 zz-user。login varchar(20)? 为唯一用户名，sms_key char(64)? 为经过验证码校验的手机号带密钥摘要，phone_suffix varchar(4)? 为展示尾号。phone_ciphertext bytea? 加密保存已验证的登录手机号，用于本人报名时自动填写。旧 phone_key 仅兼容密码登录，旧 device_digest、device_expires 不再参与登录。 |
| zz-member-code | phone_key char(64) 主键为手机号带密钥摘要，phone_suffix 为展示尾号。code_digest 和 setup_digest 分别保存验证码和资料设置凭证的摘要。phone_ciphertext bytea? 临时保存首次验证成功后的加密手机号，完成设置后清空。attempts 记录尝试次数，sent_at 和 expires_at 为发送和过期时间。 |
| zz-member-session | digest char(64) 主键为会话摘要，user_id uuid 关联会员，expires_at timestamptz 为失效时间。 |
| zz-login-limit | bucket char(64) 主键为限流对象摘要，attempts int 为次数，expires_at timestamptz 为窗口结束时间。 |
| zz-job-contact | job_id uuid 主键关联职位，company_id uuid 关联企业，payload jsonb 保存发布者名和联系方式。 |
| zz-course | id int 自增主键，title varchar(80) 为班名，fee int 为费用（元），location、schedule 各 varchar(150) 为地点和时间，summary varchar(1000) 为简介。 |
| zz-enrollment | course_id int 关联课程，user_id uuid 关联会员，两列组成主键。name varchar(40) 为姓名，contact varchar(11) 为通知手机，created_at timestamptz 为报名时间。 |
