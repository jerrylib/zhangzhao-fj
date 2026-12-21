# 运营后台使用说明

本地入口为 [管理后台](http://127.0.0.1:5173/)。在项目根目录运行 `pnpm dev` 即可同时启动本地 Web、后台和 API，数据库使用 Docker 已有的外部数据卷。

## 第一次登录

初始超级管理员账号为 `admin`，随机密码保存在本机项目目录的 `.secrets/admin-initial.txt`。该文件仅记录初始值，修改密码后不再有效。首次登录后点击右上角头像，选择「修改密码」，再用新密码登录。请将密码存入密码管理器，妥善处理初始密码文件。系统不会把改过的密码写回该文件。

## 分配权限

1. 在「角色权限」新建角色，或编辑已有角色。按页面选择无权限、只读或管理，保存时至少选择一个页面。
2. 在「管理员」添加账号，设置姓名、账号、初始密码并勾选一个或多个角色。账号为 3 至 48 个小写英文字母、数字、点、下划线或短横线。密码至少 10 位。
3. 已启用角色的权限按页面取最高级别。工作台与日志只提供查看。角色及管理员可授权普通管理员查看，只有超级管理员能修改。超级管理员本身不参与角色分配，无法通过列表停用。
4. 停用角色后，成员仍保留其他有效角色。停用账号或重设密码会使该账号现有会话失效。后端逐次检查页面权限，前端切换页面时同步菜单。已经打开的页面不会主动推送刷新。

预置招聘运营、企业专员、只读观察员三个可编辑角色。工作台权限允许查看全站汇总数量。岗位编辑包含选择公司、分类和福利所需的数据。角色只限制页面访问及管理操作，尚未按城市或员工归属隔离记录。

## 维护招聘信息

先在「公司管理」维护企业资料，人工核实后设为「已认证」。在「职位分类」添加名称和唯一代码，可选录入行政区域、福利标签。然后在「岗位管理」选择公司和分类，填写岗位说明及薪资。界面输入人民币元，服务端存为分。

草稿、下架、停用、过期等条件会影响官网展示。需要对外展示时选择「已发布」，并确保公司已认证、城市和分类已启用。刷新官网即可核对公开结果。已创建岗位的公司不可改绑。管理员代发岗位不会让该账号成为企业招聘成员。岗位可下架，公司、角色和管理员可停用，保留业务历史。操作日志记录新增、更新和密码修改，不记录密码。

## 接口与安装

后端位于 `/api/v1/admin/`。登录、退出、修改密码分别使用 POST login、logout、password。GET me 获取当前用户。GET pages/{page} 按 q、state、n 搜索和分页，POST pages/{page} 新增记录，带 id 时编辑记录。请求使用 HttpOnly、SameSite=Strict Cookie，有效期 8 小时。写入请求需带 `X-ZZ-Admin: 1`。开发服务器和容器 Nginx 均转发同源 API。

新环境执行 `node infrastructure/docker/prepare.mjs` 后再启动 Compose。首次创建空库会依次执行初始建表、站点、公开接口授权以及 [003_admin.sql](../../apps/api/prisma/003_admin.sql)。后台使用单独的数据库角色 `zz_admin_api`。当前本机数据库已执行升级，请勿重复执行初始迁移。

对于尚未升级的旧卷，先备份，保留原密码文件并执行下列命令。数据库容器重新创建后会挂载新的授权脚本和密钥。

```sh
node infrastructure/docker/prepare.mjs
docker compose up -d --wait db
docker compose exec -T db psql -X -U postgres -d zhangzhao -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/32-admin.sql
docker compose up -d --build --wait api admin
```

Linux 上请确保数据库进程可读取对应挂载的密码和初始化哈希，API 进程仅需读取两个应用数据库密码。生产部署应使用该环境独立生成的凭据、HTTPS 和 `ADMIN_SECURE_COOKIE=true`。不要把本机初始密码或数据库快照发布到公共仓库。

## 界面

[登录页](../design/screenshots/admin-login.png) · [工作台](../design/screenshots/admin-overview.png) · [角色授权](../design/screenshots/admin-edit.png) · [岗位表单](../design/screenshots/admin-job.png)
