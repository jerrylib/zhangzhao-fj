# 接口说明

本地基础地址为 `http://127.0.0.1:3001/api/v1`。

## 招聘首页查询

`GET /api/v1/discovery` 供官网与 WAP 使用，无需登录。开发环境通过前端相对路径访问，Docker 生产构建使用 Compose 的 API 服务名。

| 参数 | 说明 |
| --- | --- |
| city | 已开通城市的 slug，默认 fuzhou |
| mode | jobs 查询职位，companies 汇总匹配职位的企业 |
| sort | recommended 按有效置顶和刷新时间排序，企业按匹配职位数排序。latest 按发布时间排序 |
| q | 公司或职位名称中包含的关键词，最多 100 个字符 |
| type | full_time、part_time、intern 或 temporary |
| area、category | 区域或职位类别 UUID，区域含下级街道，类别按所选 ID 精确匹配 |
| page | 页码从 1 开始，每页最多 12 条，hasMore 表示能否继续翻页 |

响应包含 site、cities、areas、categories、workTypes、mode、page、hasMore 和 items。只展示已认证企业、启用分类、已发布且未过期的岗位。金额按分返回。查询无记录时返回空数组，参数无效返回 400，城市未开通返回 404，数据服务不可用返回 503。

新卷自动执行 [31-discovery.sql](../../infrastructure/docker/31-discovery.sql)。已有数据库升级时需单独执行此授权脚本，本机已应用。该脚本仅增加公开查询的列级 SELECT 权限。

## 公开详情页

| 页面 | Web 路由 | WAP 路由 | 查询接口 |
| --- | --- | --- | --- |
| 企业详情 | `/company/:id` | `/wap/company/:id` | `GET /api/v1/discovery/companies/:id?page=1` |
| 岗位详情 | `/job/:id` | `/wap/job/:id` | `GET /api/v1/discovery/jobs/:id` |

`:id` 使用对应记录的 UUID。企业详情包含简介、行业、规模、在招岗位总数及分页列表，每页 12 条。岗位详情包含职位描述、薪资、福利、工作要求和所属企业的 `company_id`。只展示已开通城市中通过认证的在招企业和有效公开岗位。无效 ID、不可见记录或没有对应岗位的分页返回 404，页码格式错误或超出 1 至 10000 的范围返回 400。`/company` 仍为企业招聘中心。

## 健康检查

`GET /health` 无需登录。正常响应为 HTTP 200。

```json
{ "status": "ok" }
```

该接口只检查进程响应。另有 `GET /health/db` 通过 pg 驱动查询 `"zz-city"` 表。成功时返回 HTTP 200 和同样的响应体，未配置数据库或连接失败时返回 HTTP 503。Compose 使用后者判断 API 就绪状态。
