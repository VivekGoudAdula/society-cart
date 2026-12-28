import React from 'react'

// ISO 18004 QR Byte-mode Versions 1-9 at Error Correction Level M (00).
const VERSIONS = [
  { v: 1, total: 16, ec: 10, g1b: 1, g1d: 16, g2b: 0, g2d: 0, align: [] as number[] },
  { v: 2, total: 28, ec: 16, g1b: 1, g1d: 28, g2b: 0, g2d: 0, align: [6, 18] },
  { v: 3, total: 44, ec: 26, g1b: 1, g1d: 44, g2b: 0, g2d: 0, align: [6, 22] },
  { v: 4, total: 64, ec: 18, g1b: 2, g1d: 32, g2b: 0, g2d: 0, align: [6, 26] },
  { v: 5, total: 86, ec: 24, g1b: 2, g1d: 43, g2b: 0, g2d: 0, align: [6, 30] },
  { v: 6, total: 108, ec: 16, g1b: 4, g1d: 27, g2b: 0, g2d: 0, align: [6, 34] },
  { v: 7, total: 124, ec: 18, g1b: 4, g1d: 31, g2b: 0, g2d: 0, align: [6, 22, 38] },
  { v: 8, total: 154, ec: 22, g1b: 2, g1d: 38, g2b: 2, g2d: 39, align: [6, 24, 42] },
  { v: 9, total: 182, ec: 22, g1b: 3, g1d: 36, g2b: 2, g2d: 37, align: [6, 26, 46] },
]

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  GF_EXP[i] = x
  GF_EXP[i + 255] = x
  GF_LOG[x] = i
  x = x & 0x80 ? (x << 1) ^ 0x11d : x << 1
}

function gfMul(a: number, b: number) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsRemainder(data: number[], ecLen: number): number[] {
  let gen = [1]
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(gen.length + 1).fill(0)
    const factor = GF_EXP[i]
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j]
      next[j + 1] ^= gfMul(gen[j], factor)
    }
    gen = next
  }
  const rem = new Array<number>(ecLen).fill(0)
  for (const byte of data) {
    const lead = byte ^ rem.shift()!
    rem.push(0)
    if (lead) {
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], lead)
    }
  }
  return rem
}

function bchFormat(mask: number): number {
  let d = mask << 10
  while (d >= 1024) d ^= 0x537 << (Math.floor(Math.log2(d)) - 10)
  return ((mask << 10) | d) ^ 0x5412
}

function bchVersion(ver: number): number {
  let d = ver << 12
  while (d >= 4096) d ^= 0x1f25 << (Math.floor(Math.log2(d)) - 12)
  return (ver << 12) | d
}

/** Encode a UTF-8 string into an ISO 18004 QR boolean matrix (true = dark module). */
export function qrMatrix(text: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text))
  const spec = VERSIONS.find((v) => v.total - 2 >= bytes.length)
  if (!spec) throw Error('Text too long for QR code.')

  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1)
  }
  pushBits(0b0100, 4) // Byte mode
  pushBits(bytes.length, 8) // Byte count (V1-9)
  for (const b of bytes) pushBits(b, 8)
  pushBits(0, Math.min(4, spec.total * 8 - bits.length))
  while (bits.length % 8) bits.push(0)

  const dataWords: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let w = 0
    for (let j = 0; j < 8; j++) w = (w << 1) | bits[i + j]
    dataWords.push(w)
  }
  const pads = [0xec, 0x11]
  for (let i = 0; dataWords.length < spec.total; i++) dataWords.push(pads[i % 2])

  const blocks: { data: number[]; ec: number[] }[] = []
  let offset = 0
  for (let b = 0; b < spec.g1b + spec.g2b; b++) {
    const len = b < spec.g1b ? spec.g1d : spec.g2d
    const slice = dataWords.slice(offset, offset + len)
    offset += len
    blocks.push({ data: slice, ec: rsRemainder(slice, spec.ec) })
  }

  const stream: number[] = []
  const maxDataLen = Math.max(spec.g1d, spec.g2d)
  for (let i = 0; i < maxDataLen; i++) {
    for (const b of blocks) if (i < b.data.length) stream.push(b.data[i])
  }
  for (let i = 0; i < spec.ec; i++) {
    for (const b of blocks) stream.push(b.ec[i])
  }

  const size = 17 + spec.v * 4
  const mod = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const func = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const setFunc = (r: number, c: number, dark: boolean) => {
    mod[r][c] = dark
    func[r][c] = true
  }

  const finder = (tr: number, tc: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = tr + r
        const cc = tc + c
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue
        const on =
          r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
        setFunc(rr, cc, on)
      }
    }
  }
  finder(0, 0)
  finder(0, size - 7)
  finder(size - 7, 0)

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0)
    setFunc(i, 6, i % 2 === 0)
  }

  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if ((ar <= 8 && ac <= 8) || (ar <= 8 && ac >= size - 9) || (ar >= size - 9 && ac <= 8)) continue
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          setFunc(ar + r, ac + c, Math.max(Math.abs(r), Math.abs(c)) !== 1)
        }
      }
    }
  }

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      func[8][i] = true
      func[i][8] = true
    }
  }
  for (let i = 0; i < 8; i++) {
    func[8][size - 1 - i] = true
    if (i < 7) func[size - 1 - i][8] = true
  }
  setFunc(size - 8, 8, true)

  if (spec.v >= 7) {
    const vBits = bchVersion(spec.v)
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vBits >> i) & 1)
      const r = Math.floor(i / 3)
      const c = size - 11 + (i % 3)
      setFunc(r, c, bit)
      setFunc(c, r, bit)
    }
  }

  let bitIdx = 0
  let up = true
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step
      for (const c of [col, col - 1]) {
        if (!func[r][c]) {
          const byte = stream[bitIdx >> 3] ?? 0
          mod[r][c] = Boolean((byte >> (7 - (bitIdx & 7))) & 1)
          bitIdx++
        }
      }
    }
    up = !up
  }

  const maskFn = (mask: number, r: number, c: number) => {
    switch (mask) {
      case 0: return (r + c) % 2 === 0
      case 1: return r % 2 === 0
      case 2: return c % 3 === 0
      case 3: return (r + c) % 3 === 0
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    }
  }

  let bestMask = 0
  let bestScore = Infinity
  for (let m = 0; m < 8; m++) {
    const grid = mod.map((row, r) => row.map((v, c) => (func[r][c] ? v : v !== maskFn(m, r, c))))
    let score = 0
    for (let i = 0; i < size; i++) {
      let runH = 1
      let runV = 1
      for (let j = 1; j < size; j++) {
        runH = grid[i][j] === grid[i][j - 1] ? runH + 1 : 1
        if (runH === 5) score += 3
        else if (runH > 5) score += 1
        runV = grid[j][i] === grid[j - 1][i] ? runV + 1 : 1
        if (runV === 5) score += 3
        else if (runV > 5) score += 1
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const b = grid[r][c]
        if (b === grid[r][c + 1] && b === grid[r + 1][c] && b === grid[r + 1][c + 1]) score += 3
      }
    }
    if (score < bestScore) {
      bestScore = score
      bestMask = m
    }
  }

  const finalGrid = mod.map((row, r) =>
    row.map((v, c) => (func[r][c] ? v : v !== maskFn(bestMask, r, c))),
  )
  const fmt = bchFormat(bestMask)
  for (let i = 0; i <= 5; i++) finalGrid[8][i] = Boolean((fmt >> (14 - i)) & 1)
  finalGrid[8][7] = Boolean((fmt >> 8) & 1)
  finalGrid[8][8] = Boolean((fmt >> 7) & 1)
  finalGrid[7][8] = Boolean((fmt >> 6) & 1)
  for (let i = 9; i <= 14; i++) finalGrid[14 - i][8] = Boolean((fmt >> (14 - i)) & 1)
  for (let i = 0; i < 8; i++) finalGrid[8][size - 1 - i] = Boolean((fmt >> i) & 1)
  for (let i = 0; i < 7; i++) finalGrid[size - 1 - i][8] = Boolean((fmt >> (14 - i)) & 1)
  return finalGrid
}

/** Render an ISO-18004 QR SVG element for any store URL. */
export function QrCode({ value, size = 180, label }: { value: string; size?: number; label?: string }) {
  const matrix = qrMatrix(value)
  const n = matrix.length
  const pad = 4
  const dim = n + pad * 2
  const d = matrix
    .flatMap((row, r) =>
      row.map((on, c) => (on ? `M${c + pad},${r + pad}h1v1h-1z` : '')),
    )
    .join('')
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: `0 0 ${dim} ${dim}`,
      role: 'img',
      'aria-label': label || 'Store QR code',
      shapeRendering: 'crispEdges',
      style: { background: '#ffffff', borderRadius: 12 },
    },
    React.createElement('rect', { width: dim, height: dim, fill: '#ffffff' }),
    React.createElement('path', { d, fill: '#182d24' }),
  )
}

/** Draw an A4 printable PNG poster data URL for offline sharing or download. */
export function buildPosterPng({
  store,
  url,
}: {
  store: string
  url: string
}): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1240
  canvas.height = 1754
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.fillStyle = '#f6fbf5'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(72, 72, canvas.width - 144, canvas.height - 144)
  ctx.strokeStyle = '#cce6b8'
  ctx.lineWidth = 8
  ctx.strokeRect(72, 72, canvas.width - 144, canvas.height - 144)

  ctx.fillStyle = '#176b45'
  ctx.textAlign = 'center'
  ctx.font = 'bold 42px sans-serif'
  ctx.fillText('Society Cart', canvas.width / 2, 180)

  ctx.fillStyle = '#182d24'
  ctx.font = 'bold 74px sans-serif'
  ctx.fillText(store, canvas.width / 2, 290)

  const matrix = qrMatrix(url)
  const n = matrix.length
  const qrSize = 720
  const moduleSize = Math.floor(qrSize / (n + 8))
  const totalPx = moduleSize * (n + 8)
  const ox = Math.floor((canvas.width - totalPx) / 2)
  const oy = 380
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(ox, oy, totalPx, totalPx)
  ctx.fillStyle = '#182d24'
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        ctx.fillRect(ox + (c + 4) * moduleSize, oy + (r + 4) * moduleSize, moduleSize, moduleSize)
      }
    }
  }

  let y = oy + totalPx + 100
  ctx.fillStyle = '#176b45'
  ctx.font = 'bold 42px sans-serif'
  ctx.fillText('Scan to order. Speak in Hindi, Telugu or English.', canvas.width / 2, y)
  y += 74
  ctx.fillStyle = '#182d24'
  ctx.font = 'bold 38px sans-serif'
  ctx.fillText('ऑर्डर करने के लिए स्कैन करें। हिंदी, तेलुगु या अंग्रेज़ी में बोलें।', canvas.width / 2, y)
  y += 72
  ctx.fillText('ఆర్డర్ చేయడానికి స్కాన్ చేయండి. హిందీ, తెలుగు లేదా ఇంగ్లీష్‌లో మాట్లాడండి.', canvas.width / 2, y)
  y += 96
  ctx.fillStyle = '#54675e'
  ctx.font = '28px sans-serif'
  ctx.fillText(url, canvas.width / 2, y)

  return canvas.toDataURL('image/png')
}
