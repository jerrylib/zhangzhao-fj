# zhangzhao-fj · 福州招聘平台

福州为首发城市。当前版本提供三个可独立运行的应用骨架和五个本地入口。产品范围与后续计划见[文档索引](./docs/README.md)。

## 快速启动

本地开发使用 Node.js 24、pnpm 10 和 Docker Desktop（Linux 容器）。官网、运营后台与 NestJS 在本机监听源码变化，只有 PostgreSQL/PostGIS 在 Docker 内运行。首次拉取后在仓库根目录安装依赖并启动。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

日常只需 `pnpm dev`。它先执行 `pnpm dev:db`，准备本机密码与外部卷并等待数据库就绪，再并行启动三个应用。如果此前启动过整套 Compose，先执行 `docker compose stop web admin api` 释放端口。Windows PowerShell 若限制脚本执行，可使用 `pnpm.cmd`。按 Ctrl+C 停止本地开发服务，数据库继续运行。

| 应用 | 单独启动 | 默认地址 |
| --- | --- | --- |
| [官网](./apps/web/) | `pnpm dev:web` | [电脑端](http://127.0.0.1:3000/) · [手机端](http://127.0.0.1:3000/wap) · [企业中心](http://127.0.0.1:3000/company) |
| [运营后台](./apps/admin/) | `pnpm dev:admin` | [后台首页](http://127.0.0.1:5173/) |
| [后端服务](./apps/api/) | `pnpm dev:api` | [健康检查](http://127.0.0.1:3001/api/v1/health) |

单独启动应用时，先用 `pnpm dev:db` 和 `pnpm dev:api` 准备数据服务。后端开发命令从 [dev.env](./apps/api/dev.env) 读取默认配置，通过本机 `127.0.0.1:5433` 连接 `zhangzhao`。登录用户为 `zz_api`，密码读取自本机 `.secrets/app_db_password`。该账号目前只获授业务表 `zz-city` 的查询权限。

官网和运营后台的开发服务器都把 `/api/` 请求转发给本地 NestJS。前端可直接使用 `fetch('/api/v1/health/db')`，不需要数据库凭据。点击[官网代理](http://127.0.0.1:3000/api/v1/health/db)、[后台代理](http://127.0.0.1:5173/api/v1/health/db)或[后端直连](http://127.0.0.1:3001/api/v1/health/db)应得到相同的 `{"status":"ok"}`。

## 检查与构建

[运营后台使用说明](./docs/admin/README.md)包含管理员登录、多角色配置、岗位发布、公司维护及旧数据库增量升级方式。

- `pnpm typecheck` 检查三个应用的 TypeScript 类型。
- `pnpm build` 生成官网的 `apps/web/.output`、后台的 `apps/admin/dist` 和后端的 `apps/api/dist`。
- `pnpm check` 顺序执行类型检查和生产构建。

## 预留目录

[微信小程序](./apps/miniprogram/)和[共享包](./packages/)尚未接入运行流程。请勿将真实密钥或用户资料写入仓库。

## Docker Compose

在根目录运行 `node infrastructure/docker/prepare.mjs` 初始化外部数据卷和本地密码，随后运行 `docker compose up -d --build --wait`。访问端口与直接启动开发服务相同，二者择一。详见[部署与备份](./docs/deployment/README.md)。

## 会员登录与技能培训报名

`pnpm dev:db` 会生成本地会员密钥并应用增量迁移。官网首次登录先验证手机号，再设置用户名和密码。后续可用短信验证码、用户名加密码或手机号加密码登录。微信扫码入口仅展示示意图。

`pnpm dev` 未配置短信时在登录弹窗显示随机测试码，仅限隔离的本地开发库。真实发送采用阿里云号码认证的免申请模式。将[配置样例](./apps/api/aliyun-sms.env.example)复制到 `.secrets/aliyun-sms.env`，已有文件直接编辑。填写 AccessKey ID、AccessKey Secret 和[系统赠送签名](https://dypns.console.aliyun.com/smsCertParamsConfig/sign)。后端使用登录/注册模板 `100001`，需授权 `dypns:SendSmsVerifyCode`。保存后下一次获取验证码即生效，可能产生费用。

本地私有文件已被 Git 和 Docker 构建排除。不要将密钥写入 `apps/api/dev.env`、仓库的 `config/api.env`、前端代码或示例文件。线上请按[阿里云短信配置](./docs/deployment/github-ecs.md#阿里云短信配置)单独设置服务器环境。

超级管理员可在后台「招聘管理 → 培训报名」开班。官网入口为 `/training` 和 `/wap/training`。本地集成测试使用独立的临时 PostGIS 容器，需先在 Docker 中准备好 `postgis/postgis:16-3.5` 镜像。

```powershell
pnpm --filter @zhangzhao/web build
pnpm --filter @zhangzhao/api test:members --web
```
