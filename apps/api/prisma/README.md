# 数据库基线

[设计说明](../../../docs/database/README.md) · [字段字典](../../../docs/database/dictionary.md)

| 文件 | 用途 |
| --- | --- |
| [001_init.sql](./001_init.sql) | 空库一次性执行。事务内创建 PostGIS 扩展、37 张业务表、约束、索引、中文注释及触发器。 |
| [002_fuzhou.sql](./002_fuzhou.sql) | 初始化福州站，按区划代码去重，可重复执行。 |
| [003_admin.sql](./003_admin.sql) | 初始化运营后台、权限和会话。 |
| [004_members_training.sql](./migrations/004_members_training.sql) | 网站会员、职位联系方式、课程及报名。通过开发或发布命令增量应用。 |
| [schema.prisma](./schema.prisma) | Prisma 数据模型，尚未生成客户端或接入 API。 |
| [smoke.sql](./smoke.sql) | 在测试库中检查附近职位、薪资、投递、支付和授权扣费，成功后回滚测试数据。 |

## 在空白测试库验证

使用 PostgreSQL 15+，服务器需已安装 PostGIS 3。执行脚本的用户需能创建扩展，或由管理员提前启用 PostGIS。下列命令在项目根目录执行，假设本机已有指定的空白测试库和可用的 psql。

```powershell
psql -X -v ON_ERROR_STOP=1 -d zhangzhao_test -f apps/api/prisma/001_init.sql -f apps/api/prisma/002_fuzhou.sql -f apps/api/prisma/smoke.sql
```

初始化与站点配置会保留在测试库中，只有 smoke.sql 的模拟数据会回滚。请勿直接在已运行的业务库执行初始基线。

## 维护方式

当前使用独立 SQL 文件管理基线，无需启动 NestJS。Prisma 7.10.1 已验证模型语法。PostGIS 字段在模型中用 Unsupported 表达，附近查询需要参数化的空间 SQL。部分唯一索引、CHECK 和触发器在 SQL 中单独定义，不能仅依赖 Prisma db push 重建。

后续结构变更在 migrations/ 下从 004 开始追加顺序编号 SQL，遵循 [ECS 自动迁移规则](../../../docs/deployment/github-ecs.md)，同步更新模型、字典和测试。若未来改用 Prisma Migrate，需先处理基线及工具自己的迁移记录表。
