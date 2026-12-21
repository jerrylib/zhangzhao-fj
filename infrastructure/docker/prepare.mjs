import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim()
const volume = 'zhangzhao-fj-pg16-data'
const files = ['.secrets/postgres_password', '.secrets/app_db_password']
const exists = docker('volume', 'ls', '--format', '{{.Name}}').split(/\r?\n/).includes(volume)
if (exists && files.some(file => !existsSync(file))) {
  throw new Error('Existing database volume found. Restore the original .secrets files before starting.')
}
mkdirSync('.secrets', { recursive: true, mode: 0o700 })
for (const file of files) {
  if (!existsSync(file)) {
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
  }
}
if (!exists) docker('volume', 'create', volume)
console.log('Database volume and local secrets ready.')
