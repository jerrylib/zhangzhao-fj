export const headers = {
  companies: '公司名称,城市,区域,详细地址,统一社会信用代码,所属行业,人员规模,公司介绍,审核状态',
  jobs: '岗位名称,公司名称,职位分类,城市,岗位描述,区域,详细地址,工作类型,计薪方式,最低薪资,最高薪资,学历要求,经验月数,福利,审核状态',
}

const exampleCompany = '福州示例商贸有限公司'
const examples = {
  companies: [
    exampleCompany, '福州', '鼓楼区', '示例路 88 号', '91350100XXXXXXXXXX',
    '批发和零售业', '20–99 人', '主营办公用品批发与零售。',
  ],
  jobs: [
    '销售专员', exampleCompany, '销售', '福州', '负责客户开发、订单跟进及售后回访。',
    '鼓楼区', '示例路 88 号', '全职', '月', '5000', '8000', '大专', '12', '五险一金、餐补',
  ],
}

export function importTemplate(page: keyof typeof headers) {
  return '\uFEFF' + headers[page] + '\r\n' + examples[page].join(',') + ',审核通过\r\n'
}

export function parseImport(csv: string, page: keyof typeof headers, overrideStatus = '') {
  const columns = headers[page].split(',')
  const rows: { row: number; fields: Record<string, string> }[] = []
  const input = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  let cells: string[] = []
  let value = '', quoted = false, closed = false, row = 1
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (quoted) {
      if (ch !== '"') value += ch
      else if (input[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (ch === ',' || ch === '\n') {
      cells.push(value.trim())
      value = ''
      closed = false
      if (ch === ',') continue
      if (row === 1) {
        // Older downloads lack the final review status column.
        if (cells.length === columns.length - 1) columns.pop()
        if (cells.length !== columns.length || columns.some((key, j) => key !== cells[j]))
          throw new Error('表头不匹配，请下载本页模板并保留原列顺序')
      } else if (cells.some(Boolean)) {
        if (cells.length !== columns.length) throw new Error('第 ' + row + ' 行列数与模板不符')
        // Changing only the status must never publish the sample record.
        const isExample = examples[page].every((cell, j) => cell === cells[j])
        if (!isExample) {
          const fields = Object.fromEntries(columns.map((key, j) => [key, cells[j]]))
          if (overrideStatus) fields.审核状态 = overrideStatus
          rows.push({ row, fields })
          if (rows.length > 100) throw new Error('每次最多导入 100 条，请拆分文件')
        }
      }
      cells = []
      row++
    } else if (ch === '"' && !value && !closed) quoted = true
    else if (ch === '"' || closed) throw new Error('第 ' + row + ' 行引号格式有误')
    else value += ch
  }
  if (quoted) throw new Error('第 ' + row + ' 行引号未闭合')
  if (!rows.length) throw new Error('请替换示例行或在下方填写数据')
  if (new Blob([JSON.stringify(rows)]).size > 100 * 1024) throw new Error('数据量过大，请拆分文件')
  return rows
}
