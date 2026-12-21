# 从 GitHub 发布到阿里云 ECS

适用于仓库 [jerrylib/zhangzhao-fj](https://github.com/jerrylib/zhangzhao-fj) 的 `master` 分支。第一次在 Actions 中手动发布，验收后可打开自动部署。

GitHub Actions 构建官网、API、后台镜像，默认推送到 [GitHub Container Registry](https://docs.github.com/packages/working-with-a-github-packages-registry/working-with-the-container-registry) 的 `ghcr.io/jerrylib/zhangzhao-fj`。同一仓库使用 web、api、admin 前缀和发布编号区分版本。ECS 按推送返回的摘要拉取，复用已有镜像层，恢复 Compose 的本地标签。SSH 传送配置、初始化 SQL 和部署命令。PostGIS 和 Nginx 优先复用 ECS 本机镜像，缺少时先尝试直接拉取，失败后通过同一仓库中转。

## 首次使用镜像仓库

以 ECS_USER 账号在 ECS 运行下面的检查。返回 200 或 401 说明仓库接口可达，实际下载速度需要在首次拉取时确认。若连接超时，可切换到下方的国内仓库。

```bash
curl -sS --max-time 15 -o /dev/null -w 'HTTP %{http_code}, %{time_total}s\n' https://ghcr.io/v2/
docker login ghcr.io -u 你的GitHub用户名
```

私有镜像登录时在密码提示中输入具有 `read:packages` 权限的 [GitHub PAT (classic)](https://github.com/settings/tokens/new)，账号需具有包的读取权限。不要把令牌写进仓库或命令行。登录和部署必须使用同一个 Linux 账号。妥善保护 Docker 凭据。工作流推送使用自动签发的 GITHUB_TOKEN，要求 packages: write。若已有同名包，请在包的 Manage Actions access 中授权当前仓库写入，核对包的可见性后再推送。

### 可选的国内仓库

如果上海 ECS 访问 GHCR 慢，可使用腾讯云 TCR 等支持 Docker Registry V2 的服务。创建私有仓库，在 GitHub Actions 设置下列三项，再用部署账号在 ECS 执行 `docker login 仓库主机名`。建议给 ECS 使用独立只读凭据。使用 GHCR 默认方案时将下列三项留空。

| 类型 | 名称 | 内容 |
|---|---|---|
| Variable | IMAGE_REPOSITORY | 控制台给出的完整仓库名，如 registry.example.com/team/zhangzhao-fj，不带协议和标签 |
| Secret | REGISTRY_USERNAME | 有推送权限的用户名 |
| Secret | REGISTRY_PASSWORD | 仓库访问密码或令牌 |

日志按镜像显示 Push 和 ECS pull 耗时。首次发布需要传输完整的缺失层，后续更新仅传输变化的层。定期检查仓库存储和流量用量，按需清理过期版本。更换仓库后需重新触发工作流。

## 1. 准备 ECS

目标环境为 x86_64 Linux、Bash、Docker Engine 25+、Compose 插件 2.24.4+、curl 7.71+、tar 和 flock。建议使用独立部署账号并在 ECS 控制台确认以下命令无需交互即可运行。能控制 rootful Docker 的账号实际拥有主机高权限，应限制能修改 master 和工作流的人员。

```bash
uname -m
docker info >/dev/null
docker compose version
command -v bash tar curl flock
```

确认磁盘空间充足，主机回环地址的 3000、3001 和 5173 端口空闲。SSH 需从 Actions 运行器可达。若安全组只允许固定来源，使用有固定出口地址的运行器，并相应调整工作流的 runs-on。无需公开数据库或应用端口。

## 2. 配置专用 SSH 密钥

如已有部署用密钥，可直接使用。在本机 Windows PowerShell 创建新密钥时，选择未占用的文件名，按提示将口令留空供无人值守的工作流使用。不要使用个人日常登录的主密钥。

```powershell
New-Item -ItemType Directory -Force "$HOME\.ssh" | Out-Null
ssh-keygen -t ed25519 -C "github-zhangzhao-fj" -f "$HOME\.ssh\zhangzhao_ecs"
Get-Content "$HOME\.ssh\zhangzhao_ecs.pub"
```

在 ECS 控制台以目标部署账号操作。将上一步生成的整行公钥追加到该用户的 `~/.ssh/authorized_keys`，保留已有公钥。

```bash
mkdir -p ~/.ssh
chmod 700 ~/.ssh
printf '%s\n' '替换为本机生成的整行公钥' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

在可信的 ECS 控制台生成用于校验服务器身份的 known_hosts 记录。将 HOST 改为实际公网 IP 或 SSH 域名，PORT 与 SSH 服务一致。

```bash
HOST=ecs.example.com
PORT=22
host_key_name="$HOST"
if [ "$PORT" != 22 ]; then host_key_name="[$HOST]:$PORT"; fi
awk -v host="$host_key_name" '{print host, $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

## 3. 配置 GitHub

在[仓库 Actions Secrets](https://github.com/jerrylib/zhangzhao-fj/settings/secrets/actions) 新建四个 Repository secrets。

| 名称 | 值 |
| --- | --- |
| ECS_HOST | ECS 公网 IP 或 SSH 域名，不含协议和端口 |
| ECS_USER | 上一步已授权的 Linux 用户名 |
| ECS_SSH_KEY | 本机 `zhangzhao_ecs` 私钥全文，含首尾行及换行 |
| ECS_KNOWN_HOSTS | 上面 awk 输出的主机公钥记录整行，不能填部署用户的公钥 |

私钥只粘贴到 GitHub Secret 输入框。Windows 可在本机用 `Get-Content -Raw "$HOME\.ssh\zhangzhao_ecs" | Set-Clipboard` 复制，粘贴后清空剪贴板。密钥和服务器生成的 `.secrets` 不要提交到 Git。

[仓库 Actions Variables](https://github.com/jerrylib/zhangzhao-fj/settings/variables/actions) 使用下列 Repository variables。

| 名称 | 值 |
| --- | --- |
| ECS_PORT | 可选，默认 22 |
| ECS_AUTO_DEPLOY | 初次留空。首次手动部署通过后改为小写 `true`，此后推送到 master 才会自动发布 |

## 4. 第一次发布

将本次配置一起提交到 master。若开启了分支保护，走拉取请求并合并。

```powershell
git add .gitattributes .github/workflows/deploy-ecs.yml docker-compose.prod.yml infrastructure/deploy infrastructure/docker/prepare.mjs docs/deployment
git commit -m "Deploy Compose images to Aliyun ECS through GitHub Actions"
git push origin master
```

打开 [Deploy to Aliyun ECS](https://github.com/jerrylib/zhangzhao-fj/actions/workflows/deploy-ecs.yml)，选择 Run workflow 和 master。首次推送的自动任务显示 Skipped 属于正常情况。手动任务成功后，登录服务器复查。

```bash
cd ~/zhangzhao-fj-deploy/current
export RELEASE_TAG="$(basename "$(pwd -P)")"
docker compose -p zhangzhao-fj -f docker-compose.yml -f docker-compose.prod.yml ps
curl -fsS http://127.0.0.1:3001/api/v1/health/db
```

首次创建空卷会建立 40 张业务表、福州站和 admin 超级管理员。本机开发库和用户不会上传。在可信服务器终端读取 `~/zhangzhao-fj-deploy/.secrets/admin-initial.txt`，通过 HTTPS 登录后修改密码。请备份服务端密钥及数据。已有同名数据卷时，脚本会检查对应凭据，缺失时停止。已有其他项目占用同名卷或 Compose 项目名时请先核实，勿直接接管。

## 5. 外部配置、域名和 HTTPS

首次部署前请确认 ECS 的 80、443 端口空闲。如果已有宿主机 Nginx 或面板占用，请先安排入口切换。仅 gateway 发布 80、443，已配置域名的 HTTP 请求通过 308 跳转 HTTPS。后台容器监听 5173，宿主机仅绑定 127.0.0.1:5173。生产配置的端口覆盖需要 Compose 2.24.4 或更高版本。

生产配置固定存放在 `/home/deploy/config/`。请确保部署账号可以访问 `/home/deploy` 并创建或写入配置目录。每个新版发布目录的 config 都链接到此目录。首次切换时，若新目录不存在，部署脚本会先复制旧目录 `~/zhangzhao-fj-deploy/config/`（如果有），保留旧文件。新目录已经存在时以其为准，仅从仓库模板补齐缺少的文件。手改文件请备份，应用回滚不回滚配置。不要将生产密码或证书提交到仓库。

| 宿主机配置 | 作用 |
|---|---|
| /home/deploy/config/nginx/default.conf | gateway 的域名、反向代理和 TLS 配置 |
| /home/deploy/config/admin/default.conf | 后台静态资源和同源 /api/ 转发 |
| /home/deploy/config/certs/ | gateway 只读挂载到 /etc/nginx/certs/ |
| /home/deploy/config/api.env | API 的 PGHOST、PGPORT、PGDATABASE、PGUSER、ADMIN_PGUSER 和密码文件路径 |
| /home/deploy/config/db.env | 内置 PostgreSQL 初始化参数 |
| ~/zhangzhao-fj-deploy/.secrets/ | 独立保存 postgres_password、app_db_password、admin_db_password 等凭据 |

默认域名 zhangzhao-fj.com 和 www.zhangzhao-fj.com 转发到 web:3000，admin.zhangzhao-fj.com 转发到 admin:5173，api.zhangzhao-fj.com 转发到 api:3001。替换实际域名时同步调整 HTTP 和 HTTPS 的 server_name、DNS 和安全组。保留默认站点 /gateway-health 健康检查。

首次发布前，以部署账号在 ECS 安装覆盖全部域名的 PEM 证书链和匹配的私钥。泛域名 *.zhangzhao-fj.com 不覆盖根域名。以下两条 install 命令中的源路径请换成实际证书路径。

```bash
install -d -m 700 /home/deploy/config/certs
install -m 644 /path/to/fullchain.pem /home/deploy/config/certs/fullchain.pem
install -m 600 /path/to/privkey.pem /home/deploy/config/certs/privkey.pem
```

已有 HTTP 配置不会被覆盖。升级前请对照仓库 config/nginx/default.conf 和 config/admin/default.conf 合并修改，确保网关使用 listen 443 ssl 和 admin:5173，后台使用 listen 5173。部署前会检查证书文件及 Nginx 语法。证书续期后需重载 gateway。

在 ECS 部署账号下执行以下命令，按需选择对应操作。

```bash
cd ~/zhangzhao-fj-deploy/current
export RELEASE_TAG="$(basename "$(pwd -P)")"
dc() { docker compose -p zhangzhao-fj -f docker-compose.yml -f docker-compose.prod.yml "$@"; }
# 修改入口配置后，先检查再重载。后台配置同理，将 gateway 换成 admin。
dc exec gateway nginx -t && dc exec gateway nginx -s reload
# 修改 api.env 后重新创建 API
dc up -d --no-build --pull never --no-deps --force-recreate --wait api
```

连接参数使用 PostgreSQL 标准分项环境变量。密码路径指向容器内 /run/secrets/。db.env 不会重命名已有数据库或修改已有角色密码，初始化 SQL 依赖默认库名和角色。发布仍会检查内置数据库，改用外部数据库还需单独调整初始化和检查流程。

## 6. 更新、回滚与数据保护

- 自动部署打开后，正常合并到 master 即可。要暂停，请将 ECS_AUTO_DEPLOY 改为 `false`。
- 每个版本位于 `~/zhangzhao-fj-deploy/releases/<提交号>-<运行号>-<重试号>`。current 指向健康版本，previous 指向上个版本。若应用启动或接口检查失败，脚本尝试恢复上个版本的应用镜像，任务仍显示失败以便排查。第一次发布没有可回退版本。更新时可能短暂中断。
- 已有成功版本时，可在服务器执行 `bash ~/zhangzhao-fj-deploy/previous/infrastructure/deploy/activate.sh` 手动切回。请保留回退需要的镜像和配置。数据库绑定的初始脚本可能仍来自最早版本，清理磁盘前先核对容器挂载。
- PostgreSQL 继续使用外部卷 `zhangzhao-fj-pg16-data`。应用发布不会删除或自动迁移现有数据库。若涉及新表或字段，先做好[数据库备份](README.md)，按发布计划应用兼容旧版的增量 SQL，再发布新应用。回滚不会撤销 SQL。数据库备份、磁盘清理和自动迁移需单独安排。
