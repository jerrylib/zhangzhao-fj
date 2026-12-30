// Run after the API build. Only the disposable PostGIS container receives test data.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomBytes, createHmac } = require('node:crypto')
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
// Run the official SDK through request serialization and response decoding, without network access.
const codes = new Map()
const aliyun = {
  ALIYUN_SMS_ACCESS_KEY_ID: random(), ALIYUN_SMS_ACCESS_KEY_SECRET: random(),
  ALIYUN_PNVS_SIGN_NAME: '测试赠送签名',
}
for (const key of [...Object.keys(aliyun), 'MEMBER_SMS_URL', 'MEMBER_SMS_TOKEN'])
  delete process.env[key]
process.env.MEMBER_SMS_MODE = 'preview'
const SmsClient = require('@alicloud/dypnsapi20170525').default
let smsResult = 'OK'
SmsClient.prototype.callApi = async function (params, request, runtime) {
  assert.equal(this._endpoint, 'dypnsapi.aliyuncs.com')
  assert.equal(params.action, 'SendSmsVerifyCode')
  assert.equal(runtime.autoretry, false)
  assert.equal(runtime.maxAttempts, 1)
  const { PhoneNumber: phone, SignName, TemplateCode, TemplateParam } = request.query
  assert.match(phone, /^1[3-9]\d{9}$/)
  assert.equal(SignName, aliyun.ALIYUN_PNVS_SIGN_NAME)
  assert.equal(TemplateCode, '100001')
  assert.equal(String(request.query.CodeLength), '6')
  assert.equal(String(request.query.ValidTime), '300')
  assert.equal(String(request.query.Interval), '60')
  assert.equal(String(request.query.ReturnVerifyCode), 'false')
  assert.equal(String(request.query.AutoRetry), '0')
  const {code,min} = JSON.parse(TemplateParam)
  assert.equal(min, '5')
  assert.match(code, /^\d{6}$/)
  codes.set(phone, code)
  if (smsResult === 'NoPermission')
    throw Object.assign(new Error('private request details'), {code:'NoPermission',statusCode:403})
  if (smsResult === 'timeout') throw new Error('private request details')
  return { statusCode: 200, body: { Code: smsResult === 'unsuccessful' ? 'OK' : smsResult, Success: smsResult === 'OK' } }
}
async function checkSms() {
  const { MemberSms } = require('./dist/modules/member-sms')
  const sms = new MemberSms()
  const phone = '13900000000'
  process.env.NODE_ENV = 'development'
  const file = path.join(secrets,'aliyun-sms.env')
  assert.deepEqual(await sms.send(phone,'012345'),{devCode:'012345'})
  fs.writeFileSync(file,'ALIYUN_PNVS_SIGN_NAME=test')
  await assert.rejects(sms.send(phone,'012345'),{status:503})
  const config = Object.entries({...aliyun, ALIYUN_SMS_SIGN_NAME:'旧签名',ALIYUN_SMS_TEMPLATE_CODE:'SMS_123456'}).map(([k,v])=>k+'='+v)
  fs.writeFileSync(file,config.filter(s=>!s.startsWith('ALIYUN_PNVS_SIGN_NAME=')).join('\n'))
  await assert.rejects(sms.send(phone,'012345'), {
    status:503, message:/缺少号码认证服务的赠送签名 ALIYUN_PNVS_SIGN_NAME/,
  })
  assert.equal(codes.has(phone),false)
  fs.writeFileSync(file,config.join('\n'))
  assert.deepEqual(await sms.send(phone,'012345'),{})
  assert.equal(codes.get(phone),'012345')
  smsResult = 'NoPermission'
  await assert.rejects(sms.send(phone,'012345'), {status:503, message:/dypns:SendSmsVerifyCode/})
  smsResult = 'isv.SMS_SIGNATURE_ILLEGAL'
  await assert.rejects(sms.send(phone,'012345'), {status:503, message:/ALIYUN_PNVS_SIGN_NAME.*赠送签名/})
  smsResult = 'FUNCTION_NOT_OPENED'
  await assert.rejects(sms.send(phone,'012345'), {status:503, message:/开通号码认证服务/})
  smsResult = 'BUSINESS_LIMIT_CONTROL'
  await assert.rejects(sms.send(phone,'012345'), {status:429})
  smsResult = 'OK'
  process.env.NODE_ENV = 'production'
  // Production ignores the local settings file and never returns a preview.
  await assert.rejects(sms.send(phone,'012345'),{status:503})
  Object.assign(process.env,aliyun)
  console.log('Aliyun SMS local configuration and mock SDK passed')
}
let db, app, url
async function send(account) {
  codes.delete(account)
  const result = await request('auth/code', {account}, '', 201)
  assert.deepEqual(result.data, {})
  assert.ok(codes.has(account))
  return {mode:'phone', account, secret:codes.get(account)}
}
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
    const demo = await send('13900001234')
    const {data} = await request('auth/login', demo, '', 201)
    const {cookie,cookies} = await request('auth/setup', {
      setupToken:data.setupToken, account:'proxy_user',secret:random(),
    },'',201)
    assert.equal(cookies.length,1)
    assert.equal((await request('auth',undefined,cookie)).data.user.suffix,'1234')
    assert.equal((await request('auth/training',undefined,cookie)).data.signedIn,true)
    assert.deepEqual((await request('auth/training/defaults',undefined,cookie)).data,
      {name:'proxy_user',contact:demo.account})
    console.log('Production Nuxt pages and proxy passed')
  } finally {
    url = api
    web.kill()
  }
}

async function test() {
  await checkSms()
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
  const defaults = async (cookie, status=200) =>
    (await request('auth/training/defaults',undefined,cookie,status)).data
  await defaults('',401)
  assert.equal((await request('auth/training')).data.courses[0].fee,100)
  await request('auth/training/enroll',enroll,'',401)
  const account = '13800000123'
  const pass = {mode:'password', account:'tester', secret:random()}
  await request('auth/login',{...pass, mode:'register'},'',400)
  await request('auth/code',{account},'',403,false)
  await request('auth/code',{account:'123'},'',400)
  delete process.env.ALIYUN_SMS_ACCESS_KEY_SECRET
  const missing = await request('auth/code',{account},'',503)
  assert.doesNotMatch(missing.data.message,/ALIYUN_SMS|\.secrets/)
  Object.assign(process.env,aliyun)
  const rejected = '13800000222'
  for (const [reason,status] of [
    ['NoPermission',503], ['isv.SMS_SIGNATURE_ILLEGAL',503], ['unsuccessful',503],
    ['FREQUENCY_FAIL',429], ['timeout',503],
  ]) {
    smsResult = reason
    codes.delete(rejected)
    const failed = await request('auth/code',{account:rejected},'',status)
    assert.ok(codes.has(rejected))
    assert.equal(failed.data.devCode,undefined)
    assert.doesNotMatch(failed.data.message,/private request details|isv\.|dypns:SendSmsVerifyCode|AccessKey|ALIYUN_/)
    await request('auth/login',{mode:'phone',account:rejected,secret:codes.get(rejected)},'',401)
  }
  smsResult = 'OK'
  const phone = await send(account)
  await request('auth/code',{account},'',429)
  await request('auth/login',phone,'',403,false)
  await request('auth/login',{...phone,secret:'0123'},'',400)
  await request('auth/login',{...phone,secret:phone.secret==='000000'?'000001':'000000'},'',401)
  await request('auth/login',{...phone,account:'13800000124'},'',401)
  const first = await request('auth/login',phone,'',201)
  assert.equal(first.data.user,null)
  assert.match(first.data.setupToken,/^[0-9a-f]{64}$/)
  assert.equal(first.cookies.length,0)
  await request('auth/training/enroll',enroll,first.cookie,401)
  await request('auth/login',phone,'',401)
  await request('auth/setup',pass,'',400)
  await request('auth/setup',{...pass,setupToken:random()},'',401)
  const credentials = {...pass,setupToken:first.data.setupToken}
  await request('auth/setup',{...credentials,secret:'short'},'',400)
  const setup = await request('auth/setup',credentials,'',201)
  await request('auth/setup',credentials,'',401)
  assert.deepEqual(setup.data.user,{name:'tester',suffix:'0123'})
  const personal = {name:pass.account,contact:account}
  assert.deepEqual(await defaults(setup.cookie),personal)
  assert.equal(sql(`SELECT octet_length(phone_ciphertext) FROM "zz-member" WHERE login='tester'`),'39')
  assert.equal(sql(`SELECT count(*) FROM "zz-member-code" WHERE phone_ciphertext IS NOT NULL`),'0')
  const simulateOldMember = () => sql(`UPDATE "zz-member" SET phone_ciphertext=NULL WHERE login='tester'`)
  simulateOldMember()
  assert.deepEqual(await defaults(setup.cookie),{name:pass.account,contact:null})
  assert.equal(setup.cookies.length,1)
  assert.match(setup.cookie,/^zz_member=/)
  for (const flag of ['Secure','HttpOnly','SameSite=Strict']) assert.ok(setup.cookies[0].includes(flag))
  await request('auth/logout',{},setup.cookie,201)
  await defaults(setup.cookie,401)
  assert.equal((await request('auth',undefined,setup.cookie)).data.user,null)
  const allowResend = () => sql(`UPDATE "zz-member-code" SET sent_at=now()-interval '61 seconds'`)
  allowResend()
  const fresh = await send(account)
  const attemptsLogin = await Promise.all([1,2].map(()=>request('auth/login',fresh,'',0)))
  assert.deepEqual(attemptsLogin.map(r=>r.status).sort(),[201,401])
  assert.equal(attemptsLogin.find(r=>r.status===201).data.user.name,pass.account)
  assert.deepEqual(await defaults(attemptsLogin.find(r=>r.status===201).cookie),personal)
  await request('auth/login',{...pass,secret:random()},'',401)
  const member = (await request('auth/login',pass,'',201)).cookie
  assert.deepEqual(await defaults(member),personal)
  assert.ok(!JSON.stringify((await request('auth/training',undefined,member)).data).includes(account))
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
  await request('auth/training/enroll',{...enroll,account:'proxy_user'},member,401)
  const attempts = await Promise.all([1,2].map(()=>request('auth/training/enroll',{...enroll,account:pass.account},member,0)))
  assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409])
  assert.equal((await request('auth/training',undefined,member)).data.courses[0].enrolled,true)
  assert.equal((await request('auth/training')).data.courses[0].enrolled,false)
  const roster = (await request('admin/training',undefined,admin)).data[0].people
  assert.equal(roster.length,1)
  assert.equal(roster[0].account,'tester')
  assert.equal(roster[0].contact,enroll.contact)
  assert.equal(roster[0].name,enroll.name)
  assert.deepEqual(await defaults(member),personal)
  const users = 'admin/pages/users'
  const listUsers = async (query = '') => (await request(users + '?' + query,undefined,admin)).data
  const listedPhone = async () => (await listUsers('q=tester')).rows[0].phone
  assert.equal(await listedPhone(),account)
  simulateOldMember()
  assert.equal(await listedPhone(),null)
  assert.deepEqual(await defaults(member),{name:pass.account,contact:null})
  sql(`UPDATE "zz-enrollment" SET contact='${account}' WHERE course_id=${id}`)
  assert.equal(await listedPhone(),account)
  assert.deepEqual(await defaults(member),personal)
  sql(`UPDATE "zz-enrollment" SET contact='${enroll.contact}' WHERE course_id=${id}`)
  await request('admin/training/delete',{id},admin,409)
  const changeUser = async (body, status=201) => request(users,body,admin,status)
  await request(users,undefined,member,401)
  const results = await listUsers('q=0123&state=true')
  assert.equal(results.total,1)
  const user = results.rows[0]
  assert.deepEqual(Object.keys(user).sort(),
    ['created_at','enabled','id','last_login_at','login','name','phone','phone_suffix','updated_at'])
  assert.equal(user.phone,null)
  assert.equal(user.login,'tester')
  assert.equal(user.phone_suffix,'0123')
  assert.equal(user.enabled,true)
  const disable = {id:user.id, action:'status', enabled:false}
  const edit = {id:user.id, action:'edit', name:'测试昵称', login:'tester'}
  await request(users,disable,admin,403,false)
  await changeUser({...disable,enabled:'false'},400)
  await changeUser({...edit,login:'123'},400)
  await changeUser({...edit,password:'invalid'},400)
  await changeUser({action:'delete'},400)
  const staffId = sql(`SELECT user_id FROM "zz-staff" WHERE login='admin'`)
  await changeUser({action:'delete',id:staffId},404)
  const role = {name:'用户专员',pages:{users:'read'},enabled:true}
  const roleId = (await request('admin/pages/roles',role,admin,201)).data.id
  sql(`INSERT INTO "zz-staff-role"(staff_id,role_id) SELECT id,'${roleId}' FROM "zz-staff" WHERE login='admin'`)
  sql(`UPDATE "zz-staff" SET role='operator' WHERE login='admin'`)
  await request('admin/training',undefined,admin,403)
  await request('admin/training/save',course,admin,403)
  assert.equal((await listUsers('q=TESTER')).total,1)
  await changeUser(disable,403)
  await changeUser({id:user.id,action:'delete'},403)
  sql(`UPDATE "zz-role" SET enabled=false WHERE id='${roleId}'`)
  await request(users,undefined,admin,403)
  sql(`UPDATE "zz-role" SET enabled=true,pages='{"users":"manage"}' WHERE id='${roleId}'`)
  await changeUser(edit)
  assert.equal((await listUsers('q='+encodeURIComponent(edit.name))).rows[0].id,user.id)
  await request('auth/logout',{},member,201)
  const active = (await request('auth/login',{...pass,account:phone.account},'',201)).cookie
  assert.equal(await listedPhone(),account)
  assert.deepEqual(await defaults(active),personal)
  assert.equal((await request('auth',undefined,active)).data.user.name,pass.account)
  await changeUser(disable)
  assert.equal((await listUsers('q=tester&state=false')).total,1)
  assert.equal((await listUsers('q=tester&state=true')).total,0)
  assert.equal((await request('auth',undefined,active)).data.user,null)
  assert.equal((await request(publisher,undefined,active)).data.contact,null)
  await defaults(active,401)
  await request('auth/login',pass,'',401)
  allowResend()
  await request('auth/login',await send(account),'',401)

  // A pre-migration number was never verified. Do not expose that member's account.
  const legacy = '13900009876'
  const key = createHmac('sha256',fs.readFileSync(path.join(secrets,'member_key'),'utf8')).update(legacy).digest('hex')
  sql(`WITH owner AS (INSERT INTO "zz-user"(nickname,password_hash)
    VALUES('legacy','${await hashPassword(pass.secret)}') RETURNING id)
    INSERT INTO "zz-member"(user_id,login,phone_key,phone_suffix,device_digest,device_expires)
    SELECT id,'legacy','${key}','9876','${random()}',now() FROM owner`)
  const legacyLogin = await request('auth/login',{...pass,account:legacy},'',201)
  assert.deepEqual(await defaults(legacyLogin.cookie),{name:'legacy',contact:null})
  const verified = await request('auth/login',await send(legacy),'',201)
  assert.equal(verified.data.user,null)
  const second = {...pass,setupToken:verified.data.setupToken}
  await request('auth/setup',second,'',409)
  await request('auth/setup',{...second,account:'second'},'',201)
  await request('auth/login',{...pass,account:'legacy'},'',201)
  assert.equal((await request('auth/login',{...pass,account:legacy},'',201)).data.user.name,'second')
  const sameSuffix = (await listUsers('q=9876')).rows
  assert.equal(sameSuffix.find(u=>u.login==='legacy').phone,null)
  assert.equal(sameSuffix.find(u=>u.login==='second').phone,legacy)

  await changeUser({...disable,enabled:true})
  await defaults(active,401)
  const restored = await request('auth/login',pass,'',201)
  await changeUser({...edit,login:'second'},409)
  await changeUser({...edit,login:'New_name'})
  await defaults(restored.cookie,401)
  await request('auth/login',pass,'',401)
  const renamed = {...pass,account:'new_name'}
  const latest = await request('auth/login',renamed,'',201)
  await changeUser({id:user.id,action:'delete'})
  await defaults(latest.cookie,401)
  await request('auth/login',renamed,'',401)
  // Simulate a new SMS rate-limit window after the earlier five sends to this number.
  sql(`UPDATE "zz-login-limit" SET expires_at=now()-interval '1 second'`)
  allowResend()
  await request('auth/login',await send(account),'',401)
  assert.equal((await listUsers('q=new_name')).total,0)
  await changeUser({...disable,enabled:true},404)
  await changeUser(edit,404)
  assert.equal(sql(`SELECT count(*) FROM "zz-enrollment" WHERE user_id='${user.id}'`),'1')
  assert.equal(sql(`SELECT count(*) FROM "zz-member-session" WHERE user_id='${user.id}'`),'0')
  assert.equal(sql(`SELECT count(*) FROM "zz-audit-log" WHERE target_type='users' AND target_id='${user.id}'`),'5')
  console.log('Admin user management passed')

  const expired = await send('13800000125')
  sql(`UPDATE "zz-member-code" SET expires_at=now()-interval '1 second'`)
  await request('auth/login',expired,'',401)
  const limited = await send('13800000001')
  const wrong = {...limited,secret:limited.secret==='000000'?'000001':'000000'}
  for (let i=0;i<5;i++) await request('auth/login',wrong,'',401)
  await request('auth/login',limited,'',401)
  for (let i=6;i<13;i++) await request('auth/login',wrong,'',i===12?429:401)
  console.log('Member and training integration tests passed')
}
test().catch(e=>{ console.error(e); process.exitCode=1 }).finally(async()=>{
  if (app) await app.close()
  if (db && /^[a-f0-9]{64}$/.test(db)) docker(['stop','-t','2',db])
  for (const file of fs.readdirSync(secrets)) fs.unlinkSync(path.join(secrets,file))
  fs.rmdirSync(secrets)
})
