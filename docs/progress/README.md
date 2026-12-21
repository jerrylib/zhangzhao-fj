# 开发进度

## 已初始化

- pnpm 工作区、Turborepo、本地 Git 仓库。
- Nuxt 的电脑端、手机端、企业中心预览入口。
- Vue 运营后台预览页和 NestJS 健康检查。
- 文档、共享库、小程序与部署目录。

## 数据库设计

已完成 [37 张业务表](../database/README.md)、Prisma 模型和福州站初始化脚本。已在独立内存 PostgreSQL/PostGIS 中验证建表和业务约束。

## 本地部署

[Docker Compose](../deployment/README.md) 已部署官网、后台、API 和 PostgreSQL 16 + PostGIS。数据库就绪检查、服务访问与重建容器后的数据持久化已验证。

## 尚未开发

品牌界面、业务数据读写、登录授权、招聘业务、会员支付、小程序与生产部署。
