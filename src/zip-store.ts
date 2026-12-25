import zlib from "node:zlib";

// 标准 ZIP 签名常量（小端序 uint32）
const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const END_OF_CENTRAL_DIR_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
const VERSION_NEEDED = 20;

// 预计算 IEEE 802.3 CRC32 查表，保证二进制 ZIP 校验和与标准工具完全一致
const CRC32_TABLE: readonly number[] = (() => {
  const table: number[] = [];
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) !== 0 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    }
    table.push(value >>> 0);
  }
  return table;
})();

// 计算 Buffer 的无符号 32 位 CRC32 校验值
export function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i] ?? 0;
    const tableEntry = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = (crc >>> 8) ^ tableEntry;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// 从文件尾部向前查找 EOCD（End of Central Directory）记录偏移
function findEocdOffset(zipBuffer: Buffer): number {
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let offset = zipBuffer.length - 22; offset >= minOffset; offset -= 1) {
    if (zipBuffer.readUInt32LE(offset) === END_OF_CENTRAL_DIR_SIG) {
      return offset;
    }
  }
  throw new Error("无效的 ZIP/Office 文件：未找到 EOCD 记录");
}

// 依据 Central Directory 条目定位并解压单个文件数据
function extractSingleEntry(
  zipBuffer: Buffer,
  localHeaderOffset: number,
  method: number,
  compressedSize: number,
  entryName: string
): Buffer {
  if (zipBuffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIG) {
    throw new Error(`ZIP 本地文件头签名损坏：${entryName}`);
  }
  const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
  const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + compressedSize;
  if (dataEnd > zipBuffer.length) {
    throw new Error(`ZIP 条目数据越界：${entryName}`);
  }
  const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
  if (method === METHOD_STORE) {
    return Buffer.from(compressedSlice);
  }
  if (method === METHOD_DEFLATE) {
    return zlib.inflateRawSync(compressedSlice);
  }
  throw new Error(`不支持的 ZIP 压缩方式(${method})：${entryName}`);
}

// 读取标准 ZIP（含 .docx / .xlsx / .pptx）全部条目，以 Central Directory 尺寸为准
export function readZipEntries(zipBuffer: Buffer): Map<string, Buffer> {
  const eocdOffset = findEocdOffset(zipBuffer);
  const entryCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  let cursor = zipBuffer.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, Buffer>();

  for (let i = 0; i < entryCount; i += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== CENTRAL_DIR_HEADER_SIG) {
      throw new Error(`ZIP 中央目录签名损坏（条目索引 ${i}）`);
    }
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    const entryName = zipBuffer.subarray(nameStart, nameStart + fileNameLen).toString("utf8");

    if (!entryName.endsWith("/")) {
      const content = extractSingleEntry(zipBuffer, localHeaderOffset, method, compressedSize, entryName);
      entries.set(entryName, content);
    }
    cursor = nameStart + fileNameLen + extraLen + commentLen;
  }
  return entries;
}

// 构造单个文件的 Local File Header 与压缩后字节流
function buildLocalRecord(
  nameBytes: Buffer,
  rawData: Buffer,
  compressedData: Buffer,
  method: number,
  checksum: number
): Buffer {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(LOCAL_FILE_HEADER_SIG, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(UTF8_FLAG, 6);
  header.writeUInt16LE(method, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(0, 12);
  header.writeUInt32LE(checksum, 14);
  header.writeUInt32LE(compressedData.length, 18);
  header.writeUInt32LE(rawData.length, 22);
  header.writeUInt16LE(nameBytes.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, nameBytes, compressedData]);
}

// 构造对应的 Central Directory 记录
function buildCentralRecord(
  nameBytes: Buffer,
  rawData: Buffer,
  compressedLength: number,
  method: number,
  checksum: number,
  localHeaderOffset: number
): Buffer {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(CENTRAL_DIR_HEADER_SIG, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(VERSION_NEEDED, 6);
  header.writeUInt16LE(UTF8_FLAG, 8);
  header.writeUInt16LE(method, 10);
  header.writeUInt16LE(0, 12);
  header.writeUInt16LE(0, 14);
  header.writeUInt32LE(checksum, 16);
  header.writeUInt32LE(compressedLength, 20);
  header.writeUInt32LE(rawData.length, 24);
  header.writeUInt16LE(nameBytes.length, 28);
  header.writeUInt16LE(0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(localHeaderOffset, 42);
  return Buffer.concat([header, nameBytes]);
}

// 将条目映射表打包为标准 ZIP Buffer（UTF-8 文件名、DEFLATE 压缩）
export function writeZipEntries(entries: ReadonlyMap<string, Buffer>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const [entryName, rawData] of entries.entries()) {
    const nameBytes = Buffer.from(entryName, "utf8");
    const checksum = crc32(rawData);
    const deflated = zlib.deflateRawSync(rawData);
    const shouldStore = deflated.length >= rawData.length;
    const method = shouldStore ? METHOD_STORE : METHOD_DEFLATE;
    const payload = shouldStore ? rawData : deflated;

    const localRecord = buildLocalRecord(nameBytes, rawData, payload, method, checksum);
    const centralRecord = buildCentralRecord(nameBytes, rawData, payload.length, method, checksum, offset);
    localParts.push(localRecord);
    centralParts.push(centralRecord);
    offset += localRecord.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(END_OF_CENTRAL_DIR_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.size, 8);
  eocd.writeUInt16LE(entries.size, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}
