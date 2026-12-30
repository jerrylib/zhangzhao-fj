import { z } from 'zod'

export const memberLogin = z.string().trim().toLowerCase().regex(
  /^[a-z][a-z0-9_]{2,19}$/,
  '用户名须以字母开头，由 3 至 20 位字母、数字或下划线组成',
)
