# 技术架构

采用 pnpm 工作区和 Turborepo。官网与管理后台分别构建，NestJS 提供统一接口。

| 目录 | 当前职责 |
| --- | --- |
| apps/web | Nuxt 4 + Vue 3，服务端渲染，包含电脑端、手机端和企业中心 |
| apps/admin | Vue 3 + Vite + Element Plus，独立运营后台 |
| apps/api | NestJS + TypeScript，按业务模块组织在 src/modules 下 |
| apps/miniprogram | 预留微信小程序目录 |
| packages | 预留跨端共享库 |
| infrastructure | 预留部署配置 |

后续以模块化单体组织后端，计划使用 PostgreSQL、PostGIS、Prisma 和 Redis。当前应用无需外部数据服务。
