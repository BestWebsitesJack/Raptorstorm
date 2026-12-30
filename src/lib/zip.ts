/** Builds a plain .zip. Photos are already compressed, so files are stored as they are. */
export interface ZipFile { name: string; data: Uint8Array }

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
function crc32(d: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zip(files: ZipFile[], now = new Date()): Blob {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: BlobPart[] = [], index: BlobPart[] = []
  let at = 0, indexSize = 0
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), size = f.data.length
    // The fields a file's own header and its index entry have in common.
    const common = new DataView(new ArrayBuffer(26))
    common.setUint16(0, 20, true); common.setUint16(2, 0x800, true) // names are UTF-8
    common.setUint16(6, time, true); common.setUint16(8, date, true); common.setUint32(10, crc32(f.data), true)
    common.setUint32(14, size, true); common.setUint32(18, size, true); common.setUint16(22, name.length, true)
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), common.buffer as ArrayBuffer, name, f.data as Uint8Array<ArrayBuffer>)
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true)
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common.buffer as ArrayBuffer, tail.buffer as ArrayBuffer, name)
    at += 30 + name.length + size; indexSize += 46 + name.length
  }
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, indexSize, true); end.setUint32(16, at, true)
  return new Blob([...parts, ...index, end.buffer as ArrayBuffer], { type: 'application/zip' })
}
