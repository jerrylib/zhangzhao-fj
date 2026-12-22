// Run after the API build. Only the disposable PostGIS container receives test data.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const os = require('node:os')
const { NestFactory } = require('@nestjs/core')
const docker = (args, input) => execFileSync('docker', args, { encoding: 'utf8', input }).trim()
const random = () => randomBytes(32).toString('hex')
const password = random()
const secrets = fs.mkdtempSync(path.join(os.tmpdir(), 'zz-member-test-'))
process.chdir(__dirname)
Object.assign(process.env, {
  NODE_ENV: 'production', PGUSER: 'zz_api', PGPASSWORD_FILE: path.join(secrets,'app_db_password'), PGHOST: '127.0.0.1', PGDATABASE: 'zhangzhao',
  ADMIN_PGUSER: 'zz_admin_api', ADMIN_PASSWORD_FILE: path.join(secrets, 'admin_db_password'),
})
const { hashPassword } = require('./dist/modules/admin/admin.store')
const { AppModule } = require('./dist/app.module')
let db, app, url
async function request(route, body, cookie='', expected=200, write=true) {
  const headers = { cookie, 'content-type': 'application/json' }
  if (write) headers[route.startsWith('admin/') ? 'x-zz-admin' : 'x-zz-member'] = '1'
  const r = await fetch(url + '/api/v1/' + route, {
    method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
  })
  const data = await r.json()
  const cookies = r.headers.getSetCookie()
  if (expected) assert.equal(r.status, expected, route + ': ' + (data.message || r.status))
  return { data, status: r.status, cookies, cookie: cookies.map(v => v.split(';')[0]).join('; ') }
}

// Route the built Nuxt proxy's Docker service name to the ephemeral API.
async function checkWeb() {
  const {spawn} = require('node:child_process')
  const code = `
    const network = global.fetch
    global.fetch = (target, init) => network(typeof target === 'string'
      ? target.replace('http://api:3001/', '${url}/') : target, init)
    import('../web/.output/server/index.mjs')
  `
  const web = spawn(process.execPath,['-e',code], {
    env: {...process.env,NITRO_PORT:'0',NITRO_HOST:'127.0.0.1'}, stdio:['ignore','pipe','inherit'],
  })
  const api = url
  try {
    url = await new Promise((resolve,reject)=>{
      const timer = setTimeout(()=>reject(new Error('Nuxt startup timeout')),15000)
      web.stdout.on('data', chunk=>{
        const address = chunk.toString().match(/http:\/\/127\.0\.0\.1:[0-9]+/)
        if (address) { clearTimeout(timer); resolve(address[0]) }
      })
    })
    for (const page of ['/','/wap','/training','/wap/training']) {
      const response = await fetch(url+page)
      assert.equal(response.status,200,page)
      const html = await response.text()
      assert.ok(html.includes('登录') && html.includes('培训报名') && html.includes('GTM-WNKH4TKC'),page)
    }
    const demo = {mode:'phone',account:'13900001234',secret:'1234'}
    const {cookie,cookies} = await request('auth/login',demo,'',201)
    assert.equal(cookies.length,2)
    assert.equal((await request('auth',undefined,cookie)).data.user.suffix,'1234')
    assert.equal((await request('auth/training',undefined,cookie)).data.signedIn,true)
    console.log('Production Nuxt pages and proxy passed')
  } finally {
    url = api
    web.kill()
  }
}

async function test() {
  for (const file of ['member_key','admin_db_password','app_db_password','admin_initial_hash']) {
    fs.writeFileSync(path.join(secrets,file), file === 'admin_initial_hash' ? await hashPassword(password) : random())
  }
  db = docker(['run','--rm','-d','--pull','never','-e','POSTGRES_DB=zhangzhao',
    '-e','POSTGRES_PASSWORD=' + random(), '-p','127.0.0.1::5432',
    '--mount','type=bind,source=' + secrets + ',target=/run/secrets,readonly',
    'postgis/postgis:16-3.5'])
  process.env.PGPORT = docker(['port',db,'5432/tcp']).split(':').at(-1)
  for (let i=0; i<60; i++) {
    try { docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']); break }
    catch { await delay(500) }
  }
  const sql = source => docker(['exec','-i',db,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','zhangzhao'],source)
  for (const file of ['prisma/001_init.sql','prisma/002_fuzhou.sql','../../infrastructure/docker/30-app-role.sql',
    '../../infrastructure/docker/31-discovery.sql','prisma/003_admin.sql']) sql(fs.readFileSync(file,'utf8'))
  for (const file of fs.readdirSync('prisma/migrations').filter(f=>f.endsWith('.sql')).sort()) {
    sql('BEGIN;\n'+fs.readFileSync('prisma/migrations/'+file,'utf8')+'\nCOMMIT;')
  }
  app = await NestFactory.create(AppModule, {logger:['error']})
  app.setGlobalPrefix('api/v1')
  await app.listen(0, '127.0.0.1')
  url = await app.getUrl()
  if (process.argv.includes('--web')) await checkWeb()
  const admin = (await request('admin/login',{login:'admin',password},'',201)).cookie
  const course = {title:'测试课程',schedule:'周末',location:'福州',summary:'面授',fee:0}
  const {id} = (await request('admin/training/save',course,admin,201)).data
  await request('admin/training/save',{...course,id,fee:100},admin,201)
  const enroll = {course:id,name:'学员',contact:'13900000000'}
  assert.equal((await request('auth/training')).data.courses[0].fee,100)
  await request('auth/training/enroll',enroll,'',401)
  const phone = {mode:'phone',account:'13800000123',secret:'0123'}
  await request('auth/login',phone,'',403,false)
  await request('auth/login',{...phone,secret:'0000'},'',400)
  const first = await request('auth/login',phone,'',201)
  assert.equal(first.data.user.suffix,'0123')
  assert.equal(first.cookies.length,2)
  for (const cookie of first.cookies) {
    assert.match(cookie,/Secure/)
    assert.match(cookie,/HttpOnly/)
    assert.match(cookie,/SameSite=Strict/)
  }
  await request('auth/login',phone,'',401)
  const pass = {mode:'password',account:'tester',secret:random()}
  const setup = await request('auth/setup',pass,first.cookie,201)
  assert.equal((await request('auth',undefined,first.cookie)).data.user,null)
  await request('auth/logout',{},setup.cookie,201)
  assert.equal((await request('auth',undefined,setup.cookie)).data.user,null)
  const returning = await request('auth/login',phone,first.cookie,201)
  assert.equal(returning.data.user.name,pass.account)
  await request('auth/login',{...pass,secret:random()},'',401)
  const member = (await request('auth/login',pass,'',201)).cookie
  await request('auth/login',phone,returning.cookie,401)
  await request('admin/training',undefined,member,401)
  const job = sql(`
    INSERT INTO "zz-company"(name,city_id,state)
      SELECT '招聘公司',id,'verified' FROM "zz-city" WHERE code='350100';
    INSERT INTO "zz-job-category"(code,name) VALUES('test_role','测试岗位');
    INSERT INTO "zz-job"(company_id,staff_publisher_id,city_id,category_id,title,description,state,published_at)
      SELECT c.id,s.id,c.city_id,k.id,'测试职位','职责','published',now()
      FROM "zz-company" c, "zz-staff" s, "zz-job-category" k WHERE k.code='test_role'
      RETURNING id;
  `)
  const contact = {name:'招聘人',phone:'13900000001',qq:'',wechat:'',workWechat:''}
  await request('admin/job-contacts/'+job,contact,admin,201)
  const publisher = 'auth/jobs/'+job+'/publisher'
  assert.equal((await request(publisher)).data.contact,null)
  assert.equal((await request(publisher,undefined,member)).data.contact.phone,contact.phone)
  await request('auth/training/enroll',{...enroll,contact:'bad'},member,400)
  const attempts = await Promise.all([1,2].map(()=>request('auth/training/enroll',enroll,member,0)))
  assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409])
  assert.equal((await request('auth/training',undefined,member)).data.courses[0].enrolled,true)
  assert.equal((await request('auth/training')).data.courses[0].enrolled,false)
  const roster = (await request('admin/training',undefined,admin)).data[0].people
  assert.equal(roster.length,1)
  assert.equal(roster[0].account,'tester')
  assert.equal(roster[0].contact,enroll.contact)
  await request('admin/training/delete',{id},admin,409)
  sql(`UPDATE "zz-staff" SET role='operator' WHERE login='admin'`)
  await request('admin/training',undefined,admin,403)
  await request('admin/training/save',course,admin,403)
  await request('auth/logout',{forget:true},member,201)
  await request('auth/login',phone,member,401)
  const active = (await request('auth/login',{...pass,account:phone.account},'',201)).cookie
  const other = {...pass,mode:'register',account:'second'}
  await request('auth/login',other,'',201)
  await request('auth/login',{...other,mode:'password'},'',201)
  sql(`UPDATE "zz-user" SET state='blocked' WHERE id=(SELECT user_id FROM "zz-member" WHERE login='tester')`)
  assert.equal((await request('auth',undefined,active)).data.user,null)
  await request('auth/login',pass,'',401)
  for (let i=0;i<13;i++) await request('auth/login',{...phone,account:'13800000001'},'',i===12?429:400)
  console.log('Member and training integration tests passed')
}
test().catch(e=>{ console.error(e); process.exitCode=1 }).finally(async()=>{
  if (app) await app.close()
  if (db && /^[a-f0-9]{64}$/.test(db)) docker(['stop','-t','2',db])
  for (const file of fs.readdirSync(secrets)) fs.unlinkSync(path.join(secrets,file))
  fs.rmdirSync(secrets)
})
