// Apply the same ordered, checksummed SQL files as ECS to the local Compose DB only.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const dir = 'apps/api/prisma/migrations'
const plan = [`
SET LOCAL lock_timeout = '10s';
CREATE TABLE IF NOT EXISTS public.zz_schema_migrations (
  filename text PRIMARY KEY, checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
LOCK TABLE public.zz_schema_migrations IN EXCLUSIVE MODE;
CREATE TEMP TABLE manifest(filename text COLLATE "C" PRIMARY KEY, checksum text);
`]
const migrations = []
let last = '003'
for (const name of readdirSync(dir).filter(n => !n.startsWith('.')).sort()) {
  if (!/^[0-9]{3}_[a-z0-9_]+\.sql$/.test(name) || name.slice(0,3) <= last)
    throw new Error('Invalid migration name: ' + name)
  last = name.slice(0,3)
  const sql = readFileSync(dir + '/' + name, 'utf8')
  const checksum = createHash('sha256').update(sql).digest('hex')
  plan.push(`INSERT INTO manifest VALUES ('${name}','${checksum}');`)
  migrations.push(`
SELECT NOT EXISTS (SELECT FROM zz_schema_migrations WHERE filename='${name}') AS pending \\gset
\\if :pending
\\echo Applying ${name}
${sql}
INSERT INTO zz_schema_migrations(filename,checksum) SELECT * FROM manifest WHERE filename='${name}';
\\endif`)
}
plan.push(`
DO $check$
BEGIN
  IF EXISTS (SELECT filename, checksum FROM zz_schema_migrations EXCEPT SELECT * FROM manifest)
  OR EXISTS (SELECT 1 FROM manifest m WHERE m.filename < (SELECT max(filename COLLATE "C") FROM zz_schema_migrations)
    AND NOT EXISTS (SELECT 1 FROM zz_schema_migrations h WHERE h.filename=m.filename))
  THEN RAISE EXCEPTION 'Local migration history mismatch'; END IF;
END $check$;`, ...migrations)
execFileSync('docker', ['compose','-f','docker-compose.yml','-f','docker-compose.dev.yml',
  'exec','-T','db','psql','-X','-1','-v','ON_ERROR_STOP=1','-U','postgres','-d','zhangzhao'],
  { input: plan.join('\n') + '\n', stdio: ['pipe','inherit','inherit'] })
