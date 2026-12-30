import { Injectable } from '@nestjs/common'
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { PoolClient } from 'pg'

@Injectable()
export class MemberPhones {
  private readonly key: string
  private readonly phoneEncryptionKey: Buffer

  constructor() {
    const dir = dirname(process.env.ADMIN_PASSWORD_FILE || process.env.PGPASSWORD_FILE || '')
    this.key = readFileSync(join(dir, 'member_key'), 'utf8').trim()
    if (!/^[a-f0-9]{64}$/.test(this.key)) throw new Error('Invalid member_key')
    this.phoneEncryptionKey = createHmac('sha256', this.key).update('member:phone:encryption:v1').digest()
  }

  phoneKey(account: string) {
    return createHmac('sha256', this.key).update(account).digest('hex')
  }

  // Bind the encrypted number to its verified lookup key, including during first-time setup.
  encryptPhone(account: string, key: string) {
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.phoneEncryptionKey, iv)
    cipher.setAAD(Buffer.from(key))
    const encrypted = Buffer.concat([cipher.update(account, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted])
  }

  private decryptPhone(value: Buffer, key: string) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.phoneEncryptionKey, value.subarray(0, 12))
      decipher.setAAD(Buffer.from(key))
      decipher.setAuthTag(value.subarray(12, 28))
      return Buffer.concat([decipher.update(value.subarray(28)), decipher.final()]).toString('utf8')
    } catch {
      // The user can still enter a contact manually if the stored value is unreadable.
      return null
    }
  }

  codeDigest(key: string, code: string) {
    return createHmac('sha256', this.key).update('sms:' + key + ':' + code).digest('hex')
  }

  async verifiedNumbers(db: PoolClient, ids: string[]) {
    const numbers = new Map<string, string>()
    if (!ids.length) return numbers
    const { rows } = await db.query<{
      user_id: string
      sms_key: string
      phone_ciphertext: Buffer | null
    }>(`SELECT user_id,sms_key,phone_ciphertext FROM "zz-member"
        WHERE user_id=ANY($1::uuid[]) AND sms_key IS NOT NULL`, [ids])
    const missing = new Map<string, string>()
    for (const row of rows) {
      const number = row.phone_ciphertext && this.decryptPhone(row.phone_ciphertext, row.sms_key)
      if (number) numbers.set(row.user_id, number)
      else missing.set(row.user_id, row.sms_key)
    }
    // A historical enrollment contact can belong to someone else. Verify it before use.
    if (missing.size) {
      const contacts = await db.query<{ user_id: string; contact: string }>(
        'SELECT DISTINCT user_id,contact FROM "zz-enrollment" WHERE user_id=ANY($1::uuid[])',
        [[...missing.keys()]],
      )
      for (const { user_id, contact } of contacts.rows) {
        if (this.phoneKey(contact) === missing.get(user_id)) numbers.set(user_id, contact)
      }
    }
    return numbers
  }
}
