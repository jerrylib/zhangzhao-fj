import PnvsClient, { SendSmsVerifyCodeRequest } from '@alicloud/dypnsapi20170525'
import { $OpenApiUtil } from '@alicloud/openapi-core'
import { RuntimeOptions } from '@darabonba/typescript'
import { HttpException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parseEnv } from 'node:util'

function unavailable(detail?: string) {
  return new ServiceUnavailableException(process.env.NODE_ENV === 'development' && detail
    ? '请检查 .secrets/aliyun-sms.env，' + detail
    : '短信服务暂未配置，请使用密码登录')
}

// Read the private local file on each development request so editing it needs no restart.
async function smsSettings() {
  if (process.env.NODE_ENV !== 'development' || !process.env.PGPASSWORD_FILE) return process.env
  const file = join(dirname(process.env.PGPASSWORD_FILE), 'aliyun-sms.env')
  try {
    return { ...process.env, ...parseEnv(await readFile(file, 'utf8')) }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return process.env
    throw unavailable('无法读取本地短信配置')
  }
}

@Injectable()
export class MemberSms {
  private readonly logger = new Logger(MemberSms.name)

  async send(phone: string, code: string): Promise<{ devCode?: string }> {
    const settings = await smsSettings()
    const accessKeyId = settings.ALIYUN_SMS_ACCESS_KEY_ID?.trim()
    const accessKeySecret = settings.ALIYUN_SMS_ACCESS_KEY_SECRET?.trim()
    // PNVS requires a platform-provided signature paired with its login template.
    // Never reuse a custom signature or SMS_* template from the legacy SendSms API.
    const signName = settings.ALIYUN_PNVS_SIGN_NAME?.trim()
    if (accessKeyId || accessKeySecret || signName || process.env.MEMBER_SMS_MODE === 'aliyun') {
      if (!accessKeyId || !accessKeySecret || !signName) {
        const missing = [
          !accessKeyId && 'ALIYUN_SMS_ACCESS_KEY_ID',
          !accessKeySecret && 'ALIYUN_SMS_ACCESS_KEY_SECRET',
          !signName && '号码认证服务的赠送签名 ALIYUN_PNVS_SIGN_NAME',
        ].filter(Boolean)
        throw unavailable('缺少' + missing.join('、'))
      }
      try {
        const client = new PnvsClient(new $OpenApiUtil.Config({
          accessKeyId, accessKeySecret, endpoint: 'dypnsapi.aliyuncs.com', protocol: 'https',
        }))
        // MemberController generates and verifies the code. Do not request a second code from PNVS.
        const response = await client.sendSmsVerifyCodeWithOptions(new SendSmsVerifyCodeRequest({
          phoneNumber: phone, countryCode: '86', signName, templateCode: '100001',
          templateParam: JSON.stringify({ code, min: '5' }), codeLength: 6,
          validTime: 300, interval: 60, returnVerifyCode: false, autoRetry: 0,
        }), new RuntimeOptions({
          connectTimeout: 3000, readTimeout: 5000, autoretry: false, maxAttempts: 1,
        }))
        if (response.statusCode === 200 && response.body?.code === 'OK' && response.body.success === true) return {}
        return this.failed(response.body?.code)
      } catch (error) {
        if (error instanceof HttpException) throw error
        return this.failed((error as { code?: string })?.code)
      }
    }
    if (process.env.NODE_ENV === 'development' && process.env.MEMBER_SMS_MODE === 'preview') {
      return { devCode: code }
    }
    const url = process.env.MEMBER_SMS_URL
    const token = process.env.MEMBER_SMS_TOKEN
    if (!url?.startsWith('https://') || !token) {
      throw unavailable()
    }
    try {
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ phone, code, expiresIn: 300 }),
      })
      if (!response.ok) throw new Error()
      return {}
    } catch {
      throw new ServiceUnavailableException('验证码发送失败，请稍后重试')
    }
  }

  private failed(code?: string): never {
    // SDK errors may include the request URL, phone, credentials or template parameters.
    const reason = typeof code === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(code) ? code : 'Unknown'
    this.logger.warn('Aliyun SendSmsVerifyCode failed: ' + reason)
    if (['NoPermission', 'isp.RAM_PERMISSION_DENY', 'Forbidden.RAM', 'Forbidden.RAMAccessDenied'].includes(reason)) {
      this.logger.warn('Check dypns:SendSmsVerifyCode for the RAM identity of ALIYUN_SMS_ACCESS_KEY_ID')
      if (process.env.NODE_ENV === 'development')
        throw new ServiceUnavailableException('请检查当前 AccessKey 所属 RAM 用户的 dypns:SendSmsVerifyCode 权限')
    }
    if (process.env.NODE_ENV === 'development') {
      if (['isv.SMS_SIGNATURE_ILLEGAL', 'SMS_SIGNATURE_ILLEGAL', 'isv.SIGN_NAME_ILLEGAL'].includes(reason))
        throw new ServiceUnavailableException('请将 ALIYUN_PNVS_SIGN_NAME 设为号码认证控制台中当前可用的赠送签名')
      if (['FUNCTION_NOT_OPENED', 'isv.PRODUCT_UN_SUBSCRIPT', 'isv.PRODUCT_UNSUBSCRIBE'].includes(reason))
        throw new ServiceUnavailableException('请检查当前阿里云账号是否已开通号码认证服务的短信认证功能')
    }
    if (['BUSINESS_LIMIT_CONTROL', 'FREQUENCY_FAIL', 'isv.BUSINESS_LIMIT_CONTROL', 'isp.QPS_LIMIT'].includes(reason)
      || reason.startsWith('Throttling'))
      throw new HttpException('验证码发送过于频繁，请稍后再试', 429)
    throw new ServiceUnavailableException('验证码发送失败，请稍后重试')
  }
}
