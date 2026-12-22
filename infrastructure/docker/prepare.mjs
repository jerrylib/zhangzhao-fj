import { execFileSync } from 'node:child_process'
import { randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const volume = 'zhangzhao-fj-pg16-data'
const files = ['.secrets/postgres_password', '.secrets/app_db_password']
// The ECS release script provisions the volume on the host, outside the credentials container.
const secretsOnly = process.argv.includes('--secrets-only')
const exists = !secretsOnly && docker('volume', 'ls', '--format', '{{.Name}}').split(/\r?\n/).includes(volume)
if (exists && files.some(file => !existsSync(file))) {
  throw new Error('Existing database volume found. Restore the original .secrets files before starting.')
}
mkdirSync('.secrets', { recursive: true, mode: 0o700 })
if (exists && existsSync('.secrets/admin_initial_hash') && !existsSync('.secrets/admin_db_password')) {
  throw new Error('Restore the original admin_db_password before starting this database.')
}
for (const file of [...files, '.secrets/admin_db_password', '.secrets/member_key']) {
  if (!existsSync(file)) {
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
  }
}
if (!existsSync('.secrets/admin_initial_hash')) {
  const pass = randomBytes(18).toString('base64url')
  const salt = randomBytes(16).toString('hex')
  const key = scryptSync(pass, salt, 64, { N: 32768, maxmem: 67108864 })
  const options = { flag: 'wx', mode: 0o600 }
  writeFileSync('.secrets/admin-initial.txt', pass, options)
  writeFileSync('.secrets/admin_initial_hash', salt + ':' + key.toString('hex'), options)
}
if (!exists && !secretsOnly) docker('volume', 'create', volume)
console.log(secretsOnly ? 'Deployment credentials ready.' : 'Database volume and local secrets ready.')
