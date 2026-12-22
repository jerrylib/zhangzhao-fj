import writeExcelFile, { type Row } from 'write-excel-file/browser'

export type Person = { name:string; contact:string; account:string|null; suffix:string; created:number }

export async function downloadRoster(title: string, people: Person[]) {
  const headers = ['培训班', '报名姓名', '登录账号', '联系手机', '报名时间']
  const rows: Row[] = [
    headers.map(value => ({ value, fontWeight: 'bold', backgroundColor: '#185471', color: '#FFFFFF' })),
  ]
  for (const person of people) {
    // Excel stores local wall time without a time zone. The writer serializes UTC.
    const created = new Date(person.created)
    const localTime = new Date(person.created - created.getTimezoneOffset() * 60000)
    rows.push([
      { value: title, wrap: true },
      { value: person.name, wrap: true },
      person.account || '手机尾号 ' + person.suffix,
      person.contact,
      { value: localTime, format: 'yyyy-mm-dd hh:mm:ss' },
    ])
  }
  const filename = title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
  const now = new Date()
  const timestamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(value => String(value).padStart(2, '0')).join('')
  await writeExcelFile(rows, {
    sheet: '报名名单',
    stickyRowsCount: 1,
    columns: [34, 18, 24, 18, 24].map(width => ({ width })),
  }).toFile(filename + '-报名名单-' + timestamp + '.xlsx')
}

