// Run after building the API with Node 24: node --test apps/api/test/import.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { headers, importTemplate, parseImport } from '../../admin/src/recordImport.ts'
import { importRecords } from '../dist/modules/admin/admin.import.js'

test('templates share one example company and skip it even when only the status changes', () => {
  for (const page of ['companies', 'jobs']) {
    const csv = importTemplate(page)
    const [header, sample, end] = csv.split('\r\n')
    assert.equal(header, '\uFEFF' + headers[page])
    assert.equal(end, '')
    assert.equal(sample.split(',').length, headers[page].split(',').length)
    assert.throws(() => parseImport(csv, page), /示例行/)
    assert.throws(() => parseImport(csv.replace('审核通过', '待审核'), page), /示例行/)
    const edited = sample.replace('福州示例商贸有限公司', '甲公司')
    const rows = parseImport(csv + edited, page)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].row, 3)
    assert.equal(rows[0].fields.公司名称, '甲公司')
    assert.equal(rows[0].fields.审核状态, '审核通过')
    assert.equal(parseImport(csv + edited, page, '待审核')[0].fields.审核状态, '待审核')
    assert.equal(parseImport(header + '\r\n' + edited, page)[0].row, 2)
  }
})

test('CSV handles Excel quoting, blank rows and wrong templates', () => {
  const csv = '\uFEFF' + headers.companies + '\r\n\r\n甲公司,福州,,,,,,"介绍,含""引号""\r\n第二行",'
  const [entry] = parseImport(csv, 'companies')
  assert.equal(entry.row, 3)
  assert.equal(entry.fields.公司介绍, '介绍,含"引号"\n第二行')
  assert.throws(() => parseImport(csv, 'jobs'), /表头/)
  assert.throws(() => parseImport(csv.slice(0, -2), 'companies'), /未闭合/)
  assert.throws(() => parseImport(headers.jobs, 'jobs'), /填写数据/)
})

function fixture() {
  const companies = []
  const inserts = []
  const db = {
    async query(sql, values) {
      if (sql.startsWith('INSERT') && sql.includes('RETURNING id')) {
        const record = { id: randomUUID() }
        sql.match(/\(([^)]+)\)/)[1].split(',').forEach((key, i) => record[key] = values[i])
        inserts.push(record)
        if (sql.includes('"zz-company"')) companies.push(record)
        return { rows: [record] }
      }
      if (sql.startsWith('SELECT 1 FROM "zz-company"')) {
        return { rowCount: companies.some(c => c.id === values[0] && c.state === 'verified') ? 1 : 0 }
      }
      if (sql.includes('FROM "zz-company"')) return { rows: companies }
      if (sql.includes('FROM "zz-city"')) return { rows: [{ id: randomUUID(), name: '福州' }] }
      if (sql.includes('FROM "zz-job-category"')) return { rows: [{ id: randomUUID(), name: '销售', enabled: true }] }
      return { rows: [] }
    },
  }
  const run = (page, line, override = '', legacy = false) => {
    const header = legacy ? headers[page].replace(',审核状态', '') : headers[page]
    const rows = parseImport(header + '\n' + line, page, override)
    return importRecords(db, { id: randomUUID() }, page, rows)
  }
  return { companies, inserts, run }
}

test('old templates default to pending and draft, reject missing and ambiguous names', async () => {
  const { companies, inserts, run: upload } = fixture()
  const run = (page, line) => upload(page, line, '', true)
  const job = () => run('jobs', '销售员,甲公司,销售,福州,客户维护,,,全职,月,5000,6000,,,')
  await assert.rejects(job(), /第 2 行：公司不存在/)
  await run('companies', '甲公司,福州,,,,,,')
  assert.equal(companies[0].state, 'pending')
  await assert.rejects(run('companies', '甲公司,福州,,,,,,'), /重复/)
  await job()
  assert.equal(inserts[1].company_id, companies[0].id)
  assert.equal(inserts[1].state, 'draft')
  assert.equal(inserts[1].salary_min, 500000)
  companies.push({ name: '甲公司', id: randomUUID() })
  await assert.rejects(job(), /重名/)
})

test('per-row approval verifies companies and immediately publishes jobs with a timestamp', async () => {
  const { companies, inserts, run } = fixture()
  await run('companies', '甲公司,福州,,,,,,,审核通过\n乙公司,福州,,,,,,,')
  assert.deepEqual(companies.map(c => c.state), ['verified', 'pending'])
  const job = '销售员,甲公司,销售,福州,客户维护,,,,,,,,,,'
  await run('jobs', job + '审核通过\n' + job + '待审核\n' + job)
  assert.deepEqual(inserts.slice(2).map(j => j.state), ['published', 'pending', 'draft'])
  assert.ok(inserts[2].published_at instanceof Date)
  assert.equal(inserts[3].published_at, undefined)
  await assert.rejects(run('jobs', job.replace('甲公司', '乙公司') + '已发布'), /第 2 行：发布前需确认企业已认证/)
  await assert.rejects(run('jobs', job + '已认证'), /第 2 行：审核状态/)
  await assert.rejects(run('companies', '丙公司,福州,,,,,,,已发布'), /第 2 行：审核状态/)
})

test('batch approval works with old templates and overrides explicit status', async () => {
  const { inserts, run } = fixture()
  await run('companies', '甲公司,福州,,,,,,', '已认证', true)
  await run('jobs', '销售员,甲公司,销售,福州,客户维护,,,,,,,,,,草稿', '已发布')
  assert.deepEqual(inserts.map(r => r.state), ['verified', 'published'])
})
