# Docker Compose 本地部署

要从 GitHub 的 master 分支自动发布到阿里云 ECS，请参阅 [GitHub Actions 部署与回滚](./github-ecs.md)。

在仓库根目录使用 Docker Desktop 的 Linux 容器模式。已验证 Docker Engine 28.3、Compose 2.38、Node.js 24。配置入口为 [docker-compose.yml](../../docker-compose.yml)。仅供本机开发和验收，未设置公网访问。

## 启动和更新

本页介绍全容器模式。日常本地开发见[根目录启动说明](../../README.md)。从全容器模式切换时执行 `docker compose stop web admin api`，然后运行 `pnpm dev`。要切回全容器模式，先在开发终端按 Ctrl+C，再执行下方命令。

```powershell
node infrastructure/docker/prepare.mjs
docker compose config --quiet
docker compose up -d --wait db
node infrastructure/docker/migrate-local.mjs
docker compose up -d --build --wait
docker compose ps
```

准备脚本只创建缺失的随机密码文件和独立数据卷，可重复运行。已有数据卷但密码文件丢失时，脚本会停止并提示恢复原文件。Docker 端口与直接运行 `pnpm dev` 的端口相同，二者不要同时占用。可以在项目根目录的 `.env` 中分别设置 WEB_PORT、ADMIN_PORT 和 API_PORT。

| 服务 | 访问地址 | 说明 |
| --- | --- | --- |
| web | [官网](http://127.0.0.1:3000/) · [WAP](http://127.0.0.1:3000/wap) · [企业中心](http://127.0.0.1:3000/company) | Nuxt SSR |
| admin | [后台](http://127.0.0.1:5173/) | Nginx 托管 Vite 构建产物 |
| api | [进程检查](http://127.0.0.1:3001/api/v1/health) · [数据库检查](http://127.0.0.1:3001/api/v1/health/db) | NestJS |
| db | Compose 内网 db:5432 | PostgreSQL 16 + PostGIS 3.5，基础配置不发布宿主机端口 |

开发模式额外加载 [docker-compose.dev.yml](../../docker-compose.dev.yml)，只向本机发布 `127.0.0.1:5433`。本机已有的 `docker-compose.override.yml` 也可能提供相同映射。两个模式复用同一个外部数据卷，本地调试的写入会保留。服务器上只使用基础配置，勿复制本机的 override 文件或密码。

更新全部应用时重复上方启动步骤。仅更新官网可执行 `docker compose up -d --build --wait web`。查看后端日志可用 `docker compose logs --tail 100 api`。使用 `docker compose stop` 停止，使用 `docker compose start` 恢复。

## 数据与密码

- 外部命名卷 `zhangzhao-fj-pg16-data` 挂载到 `/var/lib/postgresql/data`。Compose 更新或删除项目容器时不会删除这个外部卷。手动删除卷、清理未使用卷、重置 Docker Desktop 或磁盘损坏仍可能导致数据丢失。
- 仅首次使用空卷时执行 PostGIS、业务建表、福州站、公开查询授权和运营后台初始化。已有数据库按[后台升级说明](../admin/README.md)增量迁移，不要清空数据。
- 数据库名为 `zhangzhao`。公开招聘 API 使用只读账号 `zz_api`，后台接口使用单独账号 `zz_admin_api`。本机 `.secrets/` 已排除在 Git 和构建上下文外。数据库角色凭据与应用登录密码分别保管，变更数据库密码需同时更新角色及对应文件。
- 通过 `docker compose exec db psql -U postgres -d zhangzhao` 进入本地数据库控制台。生产环境另行设计访问和备份策略。

## 备份

以下 PowerShell 命令把自定义格式备份复制到宿主机，避免在 Windows PowerShell 中直接重定向二进制流。

```powershell
New-Item -ItemType Directory -Force -Path .\backups | Out-Null
$file = "backups/zhangzhao-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
docker compose exec -T db pg_dump -U postgres -d zhangzhao -Fc -f /tmp/zz-backup.dump
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed' }
docker compose cp db:/tmp/zz-backup.dump $file
docker compose exec -T db pg_restore --list /tmp/zz-backup.dump
```

将备份另存到独立安全位置。单库备份不包含集群级角色或本地密码文件，恢复时需先准备对应角色和 PostGIS 扩展。请在独立空库中演练恢复，避免覆盖现有数据。

## 阿里云镜像加速

Docker 引擎使用 [daemon.json 示例](../../infrastructure/docker/daemon.json) 中的 `registry-mirrors`。Docker Desktop 的设置会影响本机所有项目。迁移到新机器时，合并该字段并保留其他引擎设置，应用后运行如下命令核实。

```powershell
docker info --format '{{json .RegistryConfig.Mirrors}}'
```

镜像引用保留 Docker Hub 标准名称。阿里云地址为 `https://b4oixanm.mirror.aliyuncs.com`。本机直接请求该加速器曾被拒绝，本次基础镜像从 Docker Hub 拉取。引擎已加载配置，不代表每次请求都能通过加速器。

上线前还要配置域名、HTTPS、访问控制和异地备份，并核对备案及官网收录策略。
