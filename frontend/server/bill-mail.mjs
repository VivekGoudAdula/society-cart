import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'

const require = createRequire(import.meta.url)
export function configured() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT = '465' } = process.env
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS && ['465', '587'].includes(SMTP_PORT))
}

// Use embedded, script-specific fonts. Never fetch URLs or read filenames from a bill.
export async function makePdf(data) {
  const PDFDocument = require('pdfkit')
  const doc = new PDFDocument({ size: 'A4', margin: 40, font: null, info: { Title: data.number } })
  const chunks = []
  doc.on('data', (chunk) => chunks.push(chunk))
  const done = once(doc, 'end')
  doc.registerFont(
    'latin',
    readFileSync(require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff')),
  )
  doc.registerFont(
    'hi',
    readFileSync(
      require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff'),
    ),
  )
  doc.registerFont(
    'te',
    readFileSync(
      require.resolve('@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-400-normal.woff'),
    ),
  )
  const green = '#176B45',
    ink = '#182D24'
  function line(text, x, y, width, size = 11, right = false, color = ink) {
    const runs =
      String(text)
        .replace(/[\r\n\t]/g, ' ')
        .match(/[\u0900-\u097f₹]+|[\u0c00-\u0c7f]+|[^\u0900-\u097f₹\u0c00-\u0c7f]+/gu) || []
    const font = (s) =>
      s.match(/[\u0900-\u097f₹]/) ? 'hi' : s.match(/[\u0c00-\u0c7f]/) ? 'te' : 'latin'
    doc.fontSize(size).fillColor(color)
    const length = runs.reduce((n, s) => n + doc.font(font(s)).widthOfString(s), 0)
    const scale = Math.min(1, width / (length || 1))
    doc
      .save()
      .translate(right ? x + width - length * scale : x, y)
      .scale(scale, 1)
    let offset = 0
    for (const s of runs) {
      doc.font(font(s)).text(s, offset, 0, { lineBreak: false, baseline: 'alphabetic' })
      offset += doc.widthOfString(s)
    }
    doc.restore()
  }
  let y = 0
  function row(cells, color) {
    cells.forEach((cell, i) =>
      line(cell, [46, 252, 335, 435][i], y, [202, 75, 92, 112][i], 10, i > 0, color),
    )
  }
  function header() {
    doc.rect(0, 0, 596, 7).fill(green)
    line(data.shop, 40, 54, 515, 21, false, green)
    line(data.number, 40, 82, 320)
    line(data.date, 365, 82, 185, 11, true)
    line(data.customer, 40, 108, 510, 13)
    doc.roundedRect(39, 126, 516, 30, 6).fill('#EDF6EA')
    y = 146
    row(data.headers, green)
  }
  header()
  for (const cells of data.lines) {
    if (y > 718) {
      doc.addPage()
      header()
    }
    y += 32
    row(cells, ink)
    doc
      .moveTo(40, y + 11)
      .lineTo(550, y + 11)
      .strokeColor('#E2EBE5')
      .stroke()
  }
  if (y > 590) {
    doc.addPage()
    header()
  }
  y += 18
  for (const [label, value] of data.totals) {
    y += 27
    line(label, 305, y, 125, 12, false, green)
    line(value, 430, y, 117, 12, true, green)
  }
  if (data.upi) {
    line('UPI  ' + data.upi, 40, y + 42, 505, 12, false, green)
    if (data.pay) doc.link(40, y + 24, 505, 25, data.pay)
  }
  doc.end()
  await done
  return Buffer.concat(chunks)
}

export async function sendBill(data) {
  if (!configured() || !/^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(data.to))
    throw Error('Unavailable')
  const {
    SMTP_HOST: host,
    SMTP_USER: user,
    SMTP_PASS: pass,
    SMTP_FROM: from = user,
    SMTP_PORT = '465',
  } = process.env
  const port = Number(SMTP_PORT)
  const transport = require('nodemailer').createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  try {
    const info = await transport.sendMail({
      from,
      to: { address: data.to, name: '' },
      subject: data.subject.replace(/[\r\n]/g, ' '),
      text: data.message,
      attachments: [
        {
          filename: data.number + '.pdf',
          content: await makePdf(data),
          contentType: 'application/pdf',
        },
      ],
    })
    if (!info.accepted?.length) throw Error('Rejected')
  } finally {
    transport.close()
  }
}
