# 福州招聘平台数据库设计

初始基线包含 37 张业务表，[运营后台迁移](../../apps/api/prisma/003_admin.sql)增加 3 张，[会员与培训迁移](../../apps/api/prisma/migrations/004_members_training.sql)增加 6 张，共 46 张。模型面向 PostgreSQL 15+ 和 PostGIS 3，按城市开通站点，账号与企业跨站复用。

- [字段字典](./dictionary.md)列出字段类型、可空性、默认值、业务含义和关联键。
- [执行与验证说明](../../apps/api/prisma/README.md)说明空库初始化、福州站配置和回滚测试。
- [PostgreSQL 基线](../../apps/api/prisma/001_init.sql)是建库依据。[Prisma 模型](../../apps/api/prisma/schema.prisma)供后端映射使用。

## 表名与查询

所有业务表使用小写 `zz-` 前缀，多词用连字符连接。物理列名使用下划线，Prisma 用 `@@map` 和 `@map` 映射为模型名及驼峰属性。原生 SQL 需要用双引号包住完整表名，避免把连字符解析成减号。PostGIS 自带的系统对象不改名。

```sql
SELECT j.id, j.title, j.salary_min, j.salary_max, j.salary_unit, c.name
FROM "zz-job" j
JOIN "zz-city" s ON s.id = j.city_id
JOIN "zz-company" c ON c.id = j.company_id
WHERE s.slug = 'fuzhou' AND s.enabled
  AND c.state = 'verified' AND j.state = 'published'
  AND j.published_at <= now()
  AND (j.expires_at IS NULL OR j.expires_at > now())
ORDER BY j.published_at DESC, j.id DESC
LIMIT 20;
```

## 核心关系

图中使用 Prisma 模型名。连接线只展示主要业务关系，全部外键见字段字典。

```mermaid
erDiagram
    City ||--o{ Area : 下辖
    City ||--o{ Job : 招聘站点
    Company ||--o{ CompanyMember : 授权
    User ||--o{ CompanyMember : 担任
    CompanyMember ||--o{ Job : 发布
    User ||--o{ Resume : 创建
    Resume ||--o{ ResumeVersion : 留存
    ResumeVersion ||--o{ Application : 投递
    Job ||--o{ Application : 收到
    Application ||--o{ Interview : 安排
    ResumeVersion ||--o{ ResumeConsent : 授权
    ResumeConsent ||--o{ ResumeDownload : 允许
    Product ||--o{ Order : 购买
    Order ||--o{ Payment : 尝试
    Payment ||--o{ Refund : 退款
    Order ||--o| Membership : 激活
    Order ||--o{ Entitlement : 发放
    Entitlement ||--o{ BenefitEntry : 记账
    BenefitEntry ||--o| ResumeDownload : 扣次
    BenefitEntry ||--o| JobPin : 置顶
    BenefitEntry ||--o| AdCampaign : 投放
    AdSlot ||--o{ AdCampaign : 排期
```

## 首版业务约定

| 事项 | 采用的规则 | 将来可调整的地方 |
| --- | --- | --- |
| 多城市 | 初始只配置福州站，区县街道待导入。企业所在地与工作地可不同。 | 新城市按站点增加配置，无需分库分表。 |
| 账号 | 后台人员可分配多个角色，按页面合并权限。 | 城市范围授权表已预留，当前后台按全站管理。 |
| 招聘 | 同一账号对同一职位保留一条投递，撤回后仍受唯一约束。 | 如需重复投递，改为按招聘批次或活跃状态去重。 |
| 简历 | 每次发布新版本，投递引用当时版本。经历保存在 JSONB 中，附件使用私有存储键。 | 大规模按经历筛选时可拆分工作、教育经历表。 |
| 简历下载 | 下载授权精确到企业和简历版本，需另有有效下载额度，且简历意向城市与额度城市一致。 | 如需跨城市使用，需一起调整下载检查与权益范围。 |
| 商品 | 每单只购买一种商品，金额统一为人民币分，单城定价。套餐可以发放多项权益。 | 价格、限额和天数不预设，后续由运营配置。 |
| 收费单位 | 下载按份，置顶及广告按天，职位名额按个，刷新按次。排期使用左闭右开区间。 | 业务服务需计算排期扣量和冲突策略。 |

## 写入与安全边界

1. **区域与检索**。岗位地点用 WGS84 经纬度和 GiST 索引，附近职位可用 `ST_DWithin` 按米过滤。腾讯地图等来源的坐标需要先确认坐标系。列表查询按城市和发布状态过滤，结合分类、区县、发布时间索引。区域和分类的层级、循环引用由服务层检查。
2. **账号与隐私**。登录标识按应用区分，手机号使用统一作用域。服务端负责生成查重摘要和加密原值，密钥独立托管。禁止写入明文密码、在简历公开字段中存放手机号，或在日志中记录证件。加密字段只规定存储格式，当前未实现加解密、文件权限或隐私清理流程。
3. **投递和会话**。复合外键验证职位归属以及简历所有者。服务端检查账号、岗位有效性和访问范围，投递与状态历史在同一事务写入。消息发送角色从登录身份确定，不能直接信任客户端参数。
4. **支付与发放**。服务端核验支付渠道通知、订单金额和状态，锁定订单后写入成功交易与会员或权益。一个订单至多一条成功支付记录，每种权益至多发放一次。退款必须核对累计退款额并同步调整权益。
5. **扣减和回滚**。同一事务内锁定权益行，写入带唯一请求号的流水及具体业务凭证。流水的 `AFTER INSERT` 触发器核对有效期、变动后余额并更新额度，应用不得再扣一次。遇到重复请求应返回原结果，不能重新发放。下载触发器额外核对授权、城市、企业认证、经办成员与一次扣减。只有提交成功后才签发短时文件链接。已签发的链接需要单独管理失效策略。
6. **数据库权限**。后台管理与公开查询使用不同数据库账号。管理接口已按页面校验权限，审计日志只授予查询和写入权限。城市数据隔离和付费权益业务尚未实现。

## 业务表清单

| 领域 | 物理表名 | 用途 |
| --- | --- | --- |
| 城市与账号 | `zz-city` | 城市站点 |
| 城市与账号 | `zz-area` | 区县与街道 |
| 城市与账号 | `zz-user` | 统一用户账号 |
| 城市与账号 | `zz-identity` | 手机及微信登录标识 |
| 城市与账号 | `zz-staff` | 后台人员 |
| 城市与账号 | `zz-role` | 角色和页面权限 |
| 城市与账号 | `zz-staff-role` | 管理员与角色关联 |
| 城市与账号 | `zz-admin-session` | 后台登录会话 |
| 城市与账号 | `zz-staff-city` | 后台可管理城市 |
| 城市与账号 | `zz-audit-log` | 管理操作审计 |
| 企业与招聘 | `zz-company` | 企业主体 |
| 企业与招聘 | `zz-company-member` | 企业招聘成员 |
| 企业与招聘 | `zz-company-review` | 企业认证记录 |
| 企业与招聘 | `zz-job-category` | 多级职位分类 |
| 企业与招聘 | `zz-job` | 招聘职位 |
| 企业与招聘 | `zz-job-review` | 职位审核记录 |
| 企业与招聘 | `zz-benefit` | 福利标签 |
| 企业与招聘 | `zz-job-benefit` | 职位福利关联 |
| 企业与招聘 | `zz-favorite` | 收藏职位 |
| 求职与沟通 | `zz-resume` | 求职简历 |
| 求职与沟通 | `zz-resume-version` | 简历版本 |
| 求职与沟通 | `zz-application` | 简历投递 |
| 求职与沟通 | `zz-application-event` | 投递状态历史 |
| 求职与沟通 | `zz-interview` | 面试邀请 |
| 求职与沟通 | `zz-conversation` | 职位一对一会话 |
| 求职与沟通 | `zz-message` | 会话消息 |
| 求职与沟通 | `zz-resume-consent` | 企业下载授权 |
| 商品与付费权益 | `zz-product` | 城市商品与会员套餐 |
| 商品与付费权益 | `zz-product-benefit` | 商品权益明细 |
| 商品与付费权益 | `zz-order` | 单商品订单 |
| 商品与付费权益 | `zz-payment` | 支付尝试 |
| 商品与付费权益 | `zz-refund` | 退款记录 |
| 商品与付费权益 | `zz-membership` | 企业会员期 |
| 商品与付费权益 | `zz-entitlement` | 企业权益账户 |
| 商品与付费权益 | `zz-benefit-entry` | 权益扣减与返还流水 |
| 商品与付费权益 | `zz-resume-download` | 简历下载凭证 |
| 商品与付费权益 | `zz-job-pin` | 职位置顶排期 |
| 商品与付费权益 | `zz-ad-slot` | 城市广告位 |
| 商品与付费权益 | `zz-ad-campaign` | 广告投放计划 |
| 商品与付费权益 | `zz-ad-daily` | 广告每日统计 |

本版聚焦招聘、沟通与商业化主流程。招聘会、资讯、培训、直播、销售 CRM 等扩展业务暂未建表。
