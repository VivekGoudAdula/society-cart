import type { Bill } from './billModel'
import { billDate, printable, words } from './billLanguage'

// Canvas uses the device's native shaping for Hindi and Telugu. Each A4 page
// is one JPEG XObject, so sharing never uploads a customer's document.
export function billFile(b: Bill): File {
  const canvas = document.createElement('canvas')
  canvas.width = 1240
  canvas.height = 1754
  const ctx = canvas.getContext('2d')!
  const pages: Uint8Array[] = []
  const { headers, lines, totals, customer } = printable(b)
  const t = words[b.language]
  let y = 0
  function text(s: string, x: number, max: number, size = 28, bold = false, right = false) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px Arial, sans-serif'
    ctx.textAlign = right ? 'right' : 'left'
    ctx.fillText(s, x, y, max)
  }
  function row(cells: string[], bold = false) {
    text(cells[0], 80, 460, 27, bold)
    cells
      .slice(1)
      .forEach((cell, i) => text(cell, [735, 942, 1160][i], [170, 190, 200][i], 27, bold, true))
  }
  function start() {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 1240, 1754)
    ctx.fillStyle = '#176b45'
    ctx.fillRect(0, 0, 1240, 20)
    y = 112
    text(b.shop, 80, 900, 48, true)
    text(String(pages.length + 1), 1160, 100, 24, false, true)
    y += 65
    text(t.bill + '  ' + b.number, 80, 690, 30, true)
    text(billDate(b.date), 1160, 360, 28, false, true)
    y += 57
    text(customer, 80, 1080)
    y += 88
    ctx.fillStyle = '#e8f5e3'
    ctx.fillRect(64, y - 46, 1112, 68)
    ctx.fillStyle = '#182d24'
    row(headers, true)
  }
  function finish() {
    const data = atob(canvas.toDataURL('image/jpeg', 0.94).split(',')[1])
    pages.push(Uint8Array.from(data, (c) => c.charCodeAt(0)))
  }
  start()
  for (const line of lines) {
    if (y > 1510) {
      finish()
      start()
    }
    y += 75
    row(line)
    ctx.fillStyle = '#e4ebe5'
    ctx.fillRect(80, y + 24, 1080, 2)
    ctx.fillStyle = '#182d24'
  }
  if (y > 1230) {
    finish()
    start()
  }
  y += 52
  ctx.fillStyle = '#176b45'
  for (const [label, value] of totals) {
    y += 58
    text(label, 600, 300, 30, true)
    text(value, 1160, 250, 30, true, true)
  }
  if (b.upi) {
    y += 80
    text('UPI  ' + b.upi, 80, 1080, 26)
  }
  finish()
  return new File([imagePdf(pages)], b.number + '.pdf', { type: 'application/pdf' })
}

function imagePdf(pages: Uint8Array[]) {
  const parts: BlobPart[] = [],
    offsets = [0]
  let size = 0
  function append(data: string | Uint8Array) {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
    parts.push(bytes as BlobPart)
    size += bytes.byteLength
  }
  function object(value: string) {
    offsets.push(size)
    append(offsets.length - 1 + ' 0 obj\n' + value + '\nendobj\n')
  }
  append('%PDF-1.4\n')
  object('<< /Type /Catalog /Pages 2 0 R >>')
  object(
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ') +
      '] >>',
  )
  pages.forEach((jpeg, i) => {
    const n = 3 + i * 3
    object(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im ' +
        (n + 2) +
        ' 0 R >> >> /Contents ' +
        (n + 1) +
        ' 0 R >>',
    )
    const draw = 'q 595 0 0 842 0 0 cm /Im Do Q'
    object('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream')
    offsets.push(size)
    append(
      n +
        2 +
        ' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        jpeg.length +
        ' >>\nstream\n',
    )
    append(jpeg)
    append('\nendstream\nendobj\n')
  })
  const xref = size
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n')
  append(
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n',
  )
  return new Blob(parts, { type: 'application/pdf' })
}
