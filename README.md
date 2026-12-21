# zhangzhao-fj · 福州招聘平台

福州为首发城市。当前版本提供三个可独立运行的应用骨架和五个本地入口。产品范围与后续计划见[文档索引](./docs/README.md)。

## 快速启动

本机验证环境为 Node.js 24.13.0 和 pnpm 10.33.0。首次拉取后在仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Windows PowerShell 若限制脚本执行，可将 `pnpm` 写成 `pnpm.cmd`。无需数据库、云服务凭据或额外的环境文件。按 Ctrl+C 停止开发服务。

| 应用 | 单独启动 | 默认地址 |
| --- | --- | --- |
| [官网](./apps/web/) | `pnpm dev:web` | [电脑端](http://127.0.0.1:3000/) · [手机端](http://127.0.0.1:3000/wap) · [企业中心](http://127.0.0.1:3000/company) |
| [运营后台](./apps/admin/) | `pnpm dev:admin` | [后台首页](http://127.0.0.1:5173/) |
| [后端服务](./apps/api/) | `pnpm dev:api` | [健康检查](http://127.0.0.1:3001/api/v1/health) |

后端启动时从进程环境读取 `HOST` 与 `PORT`，默认值见 [apps/api/.env.example](./apps/api/.env.example)。

## 检查与构建

- `pnpm typecheck` 检查三个应用的 TypeScript 类型。
- `pnpm build` 生成官网的 `apps/web/.output`、后台的 `apps/admin/dist` 和后端的 `apps/api/dist`。
- `pnpm check` 顺序执行类型检查和生产构建。

## 预留目录

[微信小程序](./apps/miniprogram/)和[共享包](./packages/)尚未接入运行流程。请勿将真实密钥或用户资料写入仓库。

## Docker Compose

在根目录运行 `node infrastructure/docker/prepare.mjs` 初始化外部数据卷和本地密码，随后运行 `docker compose up -d --build --wait`。访问端口与直接启动开发服务相同，二者择一。详见[部署与备份](./docs/deployment/README.md)。
