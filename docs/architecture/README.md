# 技术架构

采用 pnpm 工作区和 Turborepo。官网与管理后台分别构建，NestJS 提供统一接口。

| 目录 | 当前职责 |
| --- | --- |
| apps/web | Nuxt 4 + Vue 3，服务端渲染，包含电脑端、手机端和企业中心 |
| apps/admin | Vue 3 + Vite + Element Plus，独立运营后台 |
| apps/api | NestJS + TypeScript，按业务模块组织在 src/modules 下 |
| apps/miniprogram | 预留微信小程序目录 |
| packages | 预留跨端共享库 |
| infrastructure | Docker 多阶段构建、初始化脚本和 Nginx 配置 |

本地 Compose 将 web、admin、api 与 PostgreSQL/PostGIS 分开运行。API 通过 pg 驱动执行数据库就绪检查。Prisma 业务查询和 Redis 尚未接入。
