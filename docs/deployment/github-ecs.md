# 从 GitHub 发布到阿里云 ECS

适用于仓库 [jerrylib/zhangzhao-fj](https://github.com/jerrylib/zhangzhao-fj) 的 `master` 分支。第一次在 Actions 中手动发布，验收后可打开自动部署。

GitHub 托管的 Linux 运行器构建官网、API、管理后台镜像，推送到上海 ACR。ECS 拉取后恢复 Compose 使用的本地标签。SSH 负责执行命令、传输配置和初始化 SQL。ECS 缺少 `postgis/postgis:16-3.5` 时，运行器也通过 ACR 分发该镜像。

## 发布前配置 ACR

1. 在上海个人实例的 `ferris0917` 命名空间创建私有仓库 `zhangzhao-fj`。同一仓库使用 `web-`、`api-`、`admin-`、`postgis-` 前缀加版本号区分镜像。已有的 toastduck-api 仓库不参与发布。
2. 在 GitHub Actions 的 Repository secrets 中另外添加 `ACR_USERNAME` 和 `ACR_PASSWORD`，填写 ACR 控制台提供的登录用户名和有推送权限的仓库访问密码。
3. 在 ECS 上以 ECS_USER 对应账号执行下方命令，按提示输入仓库访问密码。优先使用仅有拉取权限的账号，妥善保护 Docker 凭据。两个环境均需要通过 HTTPS 访问该地址。

```bash
docker login --username '替换为ACR用户名' crpi-49ga0gey2m9bonto.cn-shanghai.personal.cr.aliyuncs.com
```

## 1. 准备 ECS

目标环境为 x86_64 Linux、Bash、Docker Engine 25+、Compose 插件 2.24+、curl 7.71+、tar 和 flock。建议使用独立部署账号并在 ECS 控制台确认以下命令无需交互即可运行。能控制 rootful Docker 的账号实际拥有主机高权限，应限制能修改 master 和工作流的人员。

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

## 5. 绑定域名和 HTTPS

将域名解析到 ECS 公网 IP，安全组允许 80 和 443。在宿主机 Nginx 或面板配置证书、HTTP 跳转 HTTPS 以及以下反向代理。容器内的 Nginx 需要通过可用的网络连接宿主机。

| 域名 | 宿主机目标 |
| --- | --- |
| www.zhangzhao-fj.com | http://127.0.0.1:3000 |
| admin.zhangzhao-fj.com | http://127.0.0.1:5173 |
| api.zhangzhao-fj.com | 如需独立 API 域名，再代理到 http://127.0.0.1:3001 |

官网和管理后台已提供同源 API 转发。生产配置启用 Secure Cookie，公网后台应使用 HTTPS。域名、证书、安全组、备案和网站收录策略不在此工作流内。

## 6. 更新、回滚与数据保护

- 自动部署打开后，正常合并到 master 即可。要暂停，请将 ECS_AUTO_DEPLOY 改为 `false`。
- 每个版本位于 `~/zhangzhao-fj-deploy/releases/<提交号>-<运行号>-<重试号>`。current 指向健康版本，previous 指向上个版本。若应用启动或接口检查失败，脚本尝试恢复上个版本的应用镜像，任务仍显示失败以便排查。第一次发布没有可回退版本。更新时可能短暂中断。
- 已有成功版本时，可在服务器执行 `bash ~/zhangzhao-fj-deploy/previous/infrastructure/deploy/activate.sh` 手动切回。请保留回退需要的镜像和配置。数据库绑定的初始脚本可能仍来自最早版本，清理磁盘前先核对容器挂载。
- PostgreSQL 继续使用外部卷 `zhangzhao-fj-pg16-data`。应用发布不会删除或自动迁移现有数据库。若涉及新表或字段，先做好[数据库备份](README.md)，按发布计划应用兼容旧版的增量 SQL，再发布新应用。回滚不会撤销 SQL。数据库备份、磁盘清理和自动迁移需单独安排。
