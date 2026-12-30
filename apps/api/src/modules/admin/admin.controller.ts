import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { z } from 'zod'
import { AdminStore, pages, Page } from './admin.store'
import { readPage } from './admin.read'
import { writePage } from './admin.write'
import { importRecords } from './admin.import'
import { MemberPhones } from '../member-phones'

function checkWrite(header: string | undefined) {
  // Require a same-origin request. Cross-origin HTML forms cannot send this header.
  if (header !== '1') throw new ForbiddenException()
}

@Controller('admin')
export class AdminController {
  constructor(private store: AdminStore, private readonly phones: MemberPhones) {}

  @Post('login')
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-zz-admin') header: string,
  ) {
    checkWrite(header)
    try {
      return await this.store.login(body, req, res)
    } catch (e) {
      if (e instanceof z.ZodError) throw new BadRequestException('请检查账号和密码格式')
      throw e
    }
  }

  @Post('logout')
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers('x-zz-admin') header: string,
  ) {
    checkWrite(header)
    return this.store.logout(req, res)
  }

  @Post('password')
  updatePassword(@Req() req: Request, @Body() body: unknown, @Headers('x-zz-admin') header: string) {
    checkWrite(header)
    return this.store.changePassword(req, body)
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request) {
    return this.store.transaction((db) => this.store.current(db, req))
  }

  @Get('pages/:page')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: Request, @Param('page') page: Page, @Query() params: unknown) {
    return this.store.transaction(async (db) => {
      const me = await this.store.current(db, req)
      if (!pages.includes(page) || !me.permissions[page]) throw new ForbiddenException('没有此页面权限')
      return readPage(db, me, page, params, this.phones)
    })
  }

  @Post('pages/:page/import')
  importBatch(
    @Req() req: Request,
    @Param('page') page: Page,
    @Body() body: unknown,
    @Headers('x-zz-admin') header: string,
  ) {
    checkWrite(header)
    return this.store.transaction(async (db) => {
      const me = await this.store.current(db, req)
      if ((page !== 'companies' && page !== 'jobs') || me.permissions[page] !== 'manage')
        throw new ForbiddenException('没有此页面的管理权限')
      return importRecords(db, me, page, body)
    })
  }

  @Post('pages/:page')
  write(
    @Req() req: Request,
    @Param('page') page: Page,
    @Body() body: unknown,
    @Headers('x-zz-admin') header: string,
  ) {
    checkWrite(header)
    return this.store.transaction(async (db) => {
      const me = await this.store.current(db, req)
      if (!pages.includes(page) || me.permissions[page] !== 'manage')
        throw new ForbiddenException('没有此页面的管理权限')
      return writePage(db, me, page, body)
    })
  }
}
