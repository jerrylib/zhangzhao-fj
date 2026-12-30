# 从 GitHub 发布到阿里云 ECS

适用于仓库 [jerrylib/zhangzhao-fj](https://github.com/jerrylib/zhangzhao-fj) 的 `master` 分支。第一次在 Actions 中手动发布，验收后可打开自动部署。

GitHub 托管的 Linux 运行器构建官网、API、管理后台三个镜像，通过 SSH 发送压缩后的镜像及运行所需的配置、初始化 SQL。服务器缺少 `postgis/postgis:16-3.5` 时一并传送。ECS 不需要 GitHub 仓库凭据、阿里云 AccessKey、Node.js 或 ACR。每次发布会重新传输应用镜像，带宽受限或发布频繁时可再接入阿里云 ACR。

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
| ~/zhangzhao-fj-deploy/.secrets/ | 独立保存 postgres_password、app_db_password、admin_db_password、member_key 等凭据 |

www.zhangzhao-fj.com 转发到 web:3000，admin.zhangzhao-fj.com 转发到 admin:5173，api.zhangzhao-fj.com 转发到 api:3001。根域名的 HTTP 请求会跳转到 HTTPS 官网并保留路径和查询参数。直接访问 https://zhangzhao-fj.com 需要额外配置覆盖根域名的证书，目前默认拒绝该 TLS 握手。保留默认站点 /gateway-health 健康检查。

入口 Nginx 按域名选择证书。启用新版配置前，以部署账号将三套 PEM 证书链和匹配的私钥放到 `/home/deploy/config/certs/`。官网沿用已有文件名，API 和后台保留阿里云 Nginx 下载包中的域名文件名。请将下方源路径替换为实际路径，已有官网证书可跳过对应的两条命令。

```bash
install -d -m 700 /home/deploy/config/certs
install -m 644 /path/to/fullchain.pem /home/deploy/config/certs/fullchain.pem
install -m 600 /path/to/privkey.pem /home/deploy/config/certs/privkey.pem
for domain in api.zhangzhao-fj.com admin.zhangzhao-fj.com; do
  install -m 644 "/path/to/$domain.pem" "/home/deploy/config/certs/$domain.pem"
  install -m 600 "/path/to/$domain.key" "/home/deploy/config/certs/$domain.key"
done
```

发布脚本保留已有配置。先备份并将仓库 `config/nginx/default.conf` 中的改动合并到 ECS 的 `/home/deploy/config/nginx/default.conf`，确认每个 HTTPS 站点使用对应证书。部署时 nginx -t 会校验配置引用的文件，缺少证书或私钥不匹配时会停止部署。更新配置或续期后请按下方命令检查并重载 gateway。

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
- PostgreSQL 继续使用外部卷 `zhangzhao-fj-pg16-data`。ECS 每次激活版本时先检查 003 基线，再用 pg_dump 备份当前数据库并用 pg_restore 读取校验。备份在 releases 同级的 backups 目录，文件名含发布版本。备份或迁移失败会中止发布，旧应用继续运行。请监控磁盘、定期转存异地并清理过期备份。备份不包含集群角色、密钥和应用配置。
- 在 [migrations](../../apps/api/prisma/migrations) 中追加三位编号、小写英文数字和下划线组成的 SQL 文件，例如 `004_add_job_index.sql`。空卷初始化后和已有库都会按编号执行。系统通过 `public.zz_schema_migrations` 记录文件名、SHA-256 和执行时间。禁止修改、移除或插入早于已发布版本的脚本。只修改 Prisma 模型不会升级数据库。
- 只提交经过审核、以分号结束的事务内 SQL，按需授予应用角色权限。禁止事务控制、psql 命令和 CREATE INDEX CONCURRENTLY。本批 SQL 与版本记录一起提交，锁等待上限 10 秒。先加字段，待旧版停用后再另行删除。应用健康检查失败只回退镜像，保留已提交的迁移。需要恢复时先暂停写入，在具备原角色和扩展的独立空库用 pg_restore -e 验证备份，核对备份后新增的数据再决定切换。

### 会员和培训上线检查

- 首次部署 004 时，脚本在服务器的 `.secrets` 目录内生成 `member_key`，用于手机号查询摘要。升级已有站点需要主机提供 openssl，后续恢复数据库时必须一并恢复原密钥，请单独备份。
- 发布脚本检查网站登录状态接口、培训列表接口、电脑及手机培训页面。首次上线课程列表为空，超级管理员在「招聘管理 → 培训报名」中新增培训班。测试库里的模拟数据不会迁入。
- 开放验证码登录之前完成[阿里云短信配置](#阿里云短信配置)。短信未配置时仍可使用密码登录。生产环境不会返回测试码。
- 同一手机号间隔 60 秒可重发，六位验证码有效 5 分钟，连续输错 5 次后失效。首次验证后须在 10 分钟内设置用户名和密码，完成后才签发 7 天的会员会话。后续可用短信验证码或密码登录。
- 旧版尾号登记未核实号码归属。005 保留旧账号和报名记录，短信登录不会继承这些记录。已设密码的用户仍可用原用户名登录。手机号加密码优先匹配短信验证后创建的账号。只有尾号登记、未设置密码的用户不能再进入旧账号，历史记录关联需另行核实。
- 006 版本开始，培训报名表默认填入用户名和已验证的登录手机号。手机号使用从 `member_key` 派生的密钥加密保存。老账号在下一次用手机号成功登录后补齐密文。在此之前，只有本人的历史报名号码与已验证手机号摘要完全匹配时才回填。报名时可改填其他姓名和联系电话，修改不影响登录信息。仅超级管理员可管理课程、查看和导出报名名单。名单包含个人信息，请限制导出文件的访问范围。

### 阿里云短信配置

用户登录使用阿里云[号码认证服务的短信认证](https://help.aliyun.com/zh/pnvs/user-guide/sms-authentication-service/)，免申请自定义签名和模板。开通号码认证服务并确认短信认证可用，在[赠送签名配置](https://dypns.console.aliyun.com/smsCertParamsConfig/sign)复制一个可用签名，不带括号。系统固定搭配登录/注册模板 `100001`。签名列表可能变化，以控制台为准。

1. 为当前 AccessKey 所属的 RAM 用户授权 `dypns:SendSmsVerifyCode`。在「权限管理 → 权限策略 → 创建权限策略 → 脚本编辑」使用[最小发送策略](./aliyun-sms-send.json)，将策略绑定到对应用户。若更新已有自定义策略，需将新版本设为生效版本，保留原有来源 IP 等访问限制。原 `dysms:SendSms` 权限不包含新接口。
2. 允许 API 容器通过 HTTPS 访问 `dypnsapi.aliyuncs.com`。在 ECS 服务器的 `/home/deploy/config/api.env` 设置以下三项，保留原有数据库配置并限制文件访问。不要将密钥写入仓库。使用 `pnpm dev` 时改填本地 `.secrets/aliyun-sms.env`。

```dotenv
ALIYUN_SMS_ACCESS_KEY_ID=
ALIYUN_SMS_ACCESS_KEY_SECRET=
ALIYUN_PNVS_SIGN_NAME=
```

3. 发布新版或用生产 Compose 配置重新创建 API 容器。仅重启已有容器不会更新环境变量。本地开发每次请求会重新加载私有文件。旧的 `ALIYUN_SMS_SIGN_NAME`、`ALIYUN_SMS_TEMPLATE_CODE` 和 `ALIYUN_SMS_CODE_PARAM` 不再生效。
4. 用可接收短信的自有号码验证一次，可能产生费用。API 通过 [SendSmsVerifyCode](https://help.aliyun.com/zh/pnvs/developer-reference/api-dypnsapi-2017-05-25-sendsmsverifycode) 发送后端生成的六位数字，模板变量为 `code` 和 `min`，有效期 5 分钟。后端本地校验，无需授权云端核验接口。发送失败不会自动回退到普通短信或测试码。

若日志出现 `Aliyun SendSmsVerifyCode failed`，按错误码排查。`NoPermission` 先核对 RAM 身份和授权，`FUNCTION_NOT_OPENED` 检查号码认证服务开通情况，签名错误检查当前可用的赠送签名。避免分享手机号、请求原文、验证码和密钥。
