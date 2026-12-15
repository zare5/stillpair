// Synthetic containers for parser tests. They carry metadata, no actual media.
export const A = '3F50AC78-304D-4006-B732-BC6E17750D77'
export const B = 'B4427C3A-5230-4C5B-88E0-1E30BEB65D9E'
export const bytes = (...parts) => Buffer.concat(parts.map(p => Buffer.from(p)))
export function n(value, length = 4, little = false) {
  const b = Buffer.alloc(length)
  if (length === 8) b.writeBigUInt64BE(BigInt(value))
  else if (little) b.writeUIntLE(value, 0, length)
  else b.writeUIntBE(value, 0, length)
  return b
}
const u16 = value => n(value, 2)

export function box(type, ...parts) {
  const body = bytes(...parts)
  return bytes(n(8 + body.length), type, body)
}

export function tiff(id, { little = true, tag = 17, noteLittle = false } = {}) {
  const u = value => n(value, 2, little)
  const d = value => n(value, 4, little)
  const apple = bytes('Apple iOS\0\0\x01', noteLittle ? 'II' : 'MM',
    n(1, 2, noteLittle), n(tag, 2, noteLittle), n(2, 2, noteLittle),
    n(id.length + 1, 4, noteLittle), n(32, 4, noteLittle), n(0), id, [0])
  return bytes(little ? 'II' : 'MM', u(42), d(8),
    u(1), u(0x8769), u(4), d(1), d(26), d(0),
    u(1), u(0x927c), u(7), d(apple.length), d(44), d(0), apple)
}

export function jpeg(id, options) {
  const exif = id ? bytes('Exif\0\0', tiff(id, options)) : null
  return bytes([255, 216, 255, 224, 0, 4, 0, 1],
    exif ? bytes([255, 225], u16(2 + exif.length), exif) : [], [255, 217])
}

export function heif(id, { embedded = false, wide = false, split = false, prefix = true } = {}) {
  const item = n(wide ? 73001 : 13, wide ? 4 : 2)
  const ftyp = box('ftyp', 'mif1', n(0), 'heic')
  const iinf = box('iinf', n(0), u16(1),
    box('infe', [wide ? 3 : 2, 0, 0, 0], item, u16(0), 'Exif', [0]))
  const exif = bytes(prefix ? bytes(n(6), 'Exif\0\0') : n(0), tiff(id))
  const data = box(embedded ? 'idat' : 'mdat', n(0), exif)
  const widths = wide ? 8 : 4
  const extent = (start, size) => bytes(n(start, widths), n(size, widths))
  function meta(start) {
    const extents = split
      ? bytes(u16(2), extent(4, 21), extent(25, exif.length - 21))
      : bytes(u16(1), extent(4, exif.length))
    const iloc = box('iloc', [wide ? 2 : 1, 0, 0, 0, widths * 17, 0x40],
      n(1, wide ? 4 : 2), item, u16(embedded ? 1 : 0), u16(0), n(start), extents)
    return box('meta', n(0), iloc, iinf, embedded ? data : [])
  }
  const start = embedded ? 0 : ftyp.length + meta(0).length + 8
  return bytes(ftyp, meta(start), embedded ? [] : data)
}

export function movie(id, { full = false, udta = false, utf16 = false, decoy = B, other = null } = {}) {
  const key = name => box('mdta', 'com.apple.quicktime.' + name)
  const keys = box('keys', n(0), n(2), key('camera.lens.model'), key('content.identifier'))
  const value = (index, v) => box(n(index), box('data', n(utf16 ? 2 : 1), n(0),
    utf16 ? Buffer.from(v, 'utf16le').swap16() : v))
  const values = box('ilst', id ? value(2, id) : [], value(1, decoy), other ? value(2, other) : [])
  const meta = box('meta', full ? n(0) : [], box('hdlr', n(0), n(0), 'mdta'), values, keys)
  return bytes(box('ftyp', 'qt  ', n(0), 'qt  '), box('moov', udta ? box('udta', meta) : meta))
}

export const memory = buffer => ({
  size: buffer.length,
  read: async (start, length) => buffer.subarray(start, start + length),
})
