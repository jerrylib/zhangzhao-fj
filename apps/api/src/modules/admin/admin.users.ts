import { BadRequestException, NotFoundException } from '@nestjs/common'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { memberLogin } from '../member-account'
import { audit, type Admin } from './admin.store'

// Both lists and mutations exclude staff, including accounts with both identities.
export const visibleUsers = `
  FROM "zz-member" m JOIN "zz-user" u ON u.id=m.user_id
  WHERE u.state IN ('active','blocked')
    AND NOT EXISTS (SELECT 1 FROM "zz-staff" s WHERE s.user_id=u.id)`

const change = z.discriminatedUnion('action', [
  z.strictObject({
    id: z.uuid(), action: z.literal('edit'),
    name: z.string().trim().min(1, '请填写昵称').max(80),
    login: memberLogin.nullable(),
  }),
  z.strictObject({ id: z.uuid(), action: z.literal('status'), enabled: z.boolean() }),
  z.strictObject({ id: z.uuid(), action: z.literal('delete') }),
])

export async function changeUser(db: PoolClient, me: Admin, body: unknown) {
  const input = change.parse(body)
  const { id } = input
  // Login takes the same locks so a concurrent sign-in cannot recreate a revoked session.
  const { rows: [user] } = await db.query(
    `SELECT u.nickname,m.login ${visibleUsers} AND u.id=$1 FOR UPDATE OF m,u`, [id],
  )
  if (!user) throw new NotFoundException('用户不存在或已删除')

  let action: string
  let revoke = false
  if (input.action === 'edit') {
    if ((input.login === null) !== (user.login === null))
      throw new BadRequestException('不能新增或移除登录用户名')
    if (input.login !== user.login) {
      await db.query('UPDATE "zz-member" SET login=$2 WHERE user_id=$1', [id, input.login])
      revoke = true
    }
    await db.query('UPDATE "zz-user" SET nickname=$2 WHERE id=$1', [id, input.name])
    action = '更新'
  } else if (input.action === 'status') {
    await db.query('UPDATE "zz-user" SET state=$2 WHERE id=$1', [id, input.enabled ? 'active' : 'blocked'])
    revoke = !input.enabled
    action = input.enabled ? '启用' : '停用'
  } else {
    // Retain the member key for enrollment history and prevent reuse of the login identity.
    await db.query(`UPDATE "zz-user" SET state='closed',password_hash=NULL WHERE id=$1`, [id])
    await db.query('UPDATE "zz-member" SET phone_ciphertext=NULL WHERE user_id=$1', [id])
    revoke = true
    action = '删除'
  }
  if (revoke) await db.query('DELETE FROM "zz-member-session" WHERE user_id=$1', [id])
  await audit(db, me, 'users', id, action, user.login || user.nickname)
  return { id }
}
