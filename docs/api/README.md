# 接口说明

本地基础地址为 `http://127.0.0.1:3001/api/v1`。

## 健康检查

`GET /health` 无需登录。正常响应为 HTTP 200。

```json
{ "status": "ok" }
```

该接口只检查进程响应。另有 `GET /health/db` 通过 pg 驱动查询 `"zz-city"` 表。成功时返回 HTTP 200 和同样的响应体，未配置数据库或连接失败时返回 HTTP 503。Compose 使用后者判断 API 就绪状态。
