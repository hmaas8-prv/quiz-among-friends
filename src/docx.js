const zlib = require("node:zlib");

const MAX_COMPRESSED = 2 * 1024 * 1024;
const MAX_ENTRIES = 100;
const MAX_UNCOMPRESSED = 8 * 1024 * 1024;
const MAX_XML = 1024 * 1024;

function unzip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22 || buffer.length > MAX_COMPRESSED) throw new Error("DOCX_SIZE");
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error("DOCX_ZIP");
  const count = buffer.readUInt16LE(end + 10);
  const offset = buffer.readUInt32LE(end + 16);
  if (count > MAX_ENTRIES || offset >= buffer.length) throw new Error("DOCX_ZIP_LIMIT");
  const entries = new Map();
  let cursor = offset;
  let expanded = 0;
  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("DOCX_ZIP");
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8").replace(/\\/g, "/");
    if (!name || name.startsWith("/") || name.split("/").includes("..")) throw new Error("DOCX_PATH");
    expanded += uncompressedSize;
    if (expanded > MAX_UNCOMPRESSED) throw new Error("DOCX_ZIP_LIMIT");
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("DOCX_ZIP");
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    let data;
    if (method === 0) data = Buffer.from(compressed);
    else if (method === 8) data = zlib.inflateRawSync(compressed, { maxOutputLength: uncompressedSize + 1 });
    else throw new Error("DOCX_COMPRESSION");
    if (data.length !== uncompressedSize) throw new Error("DOCX_ZIP");
    if (entries.has(name)) throw new Error("DOCX_DUPLICATE_ENTRY");
    entries.set(name, data);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function decodeXml(value) {
  return value
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function textFromXml(xml) {
  return decodeXml(Array.from(xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g), (match) => match[1]).join(""));
}

function parseTable(xml) {
  return Array.from(xml.matchAll(/<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g), (rowMatch) =>
    Array.from(rowMatch[1].matchAll(/<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g), (cellMatch) => textFromXml(cellMatch[1]).trim())
  );
}

function parseQuestionTable(rows, optional) {
  const labels = ["Frage", "Richtige Antwort", "Falsche Antwort 1", "Falsche Antwort 2", "Falsche Antwort 3"];
  if (rows.length !== 5 || rows.some((row, index) => row.length !== 2 || row[0] !== labels[index])) throw new Error("DOCX_TEMPLATE");
  const values = rows.map((row) => row[1].trim());
  if (optional && values.every((value) => !value)) return null;
  if (values.some((value) => !value || value.length > 500)) throw new Error("DOCX_INCOMPLETE");
  if (new Set(values.slice(1).map((value) => value.toLocaleLowerCase("de-DE"))).size !== 4) throw new Error("DOCX_DUPLICATE_ANSWERS");
  return { text: values[0], answers: [{ text: values[1], correct: true }, ...values.slice(2).map((text) => ({ text, correct: false }))] };
}

function parseDocx(buffer) {
  const entries = unzip(buffer);
  const contentTypes = entries.get("[Content_Types].xml");
  const rootRelationships = entries.get("_rels/.rels");
  const document = entries.get("word/document.xml");
  if (!contentTypes || !rootRelationships || !document || contentTypes.length > MAX_XML || rootRelationships.length > MAX_XML || document.length > MAX_XML) throw new Error("DOCX_DOCUMENT");
  const contentTypeXml = contentTypes.toString("utf8");
  const rootRelationshipXml = rootRelationships.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(contentTypeXml) || /<!DOCTYPE|<!ENTITY/i.test(rootRelationshipXml)) throw new Error("DOCX_XML_ENTITY");
  const documentOverride = Array.from(contentTypeXml.matchAll(/<Override\b([^>]*)\/?\s*>/gi))
    .map((match) => match[1])
    .find((attributes) => /\bPartName\s*=\s*["']\/word\/document\.xml["']/i.test(attributes));
  const expectedMainType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
  const declaredMainType = documentOverride && documentOverride.match(/\bContentType\s*=\s*(["'])([^"']+)\1/i)?.[2];
  if (declaredMainType !== expectedMainType) throw new Error("DOCX_PACKAGE_TYPE");
  if (/macroEnabled|vbaProject/i.test(contentTypeXml) || [...entries.keys()].some((name) => /(?:^|\/)vbaProject\.bin$/i.test(name))) throw new Error("DOCX_MACRO");
  if (!/<Relationship\b(?=[^>]*\bType\s*=\s*["'][^"']*\/officeDocument["'])(?=[^>]*\bTarget\s*=\s*["']word\/document\.xml["'])[^>]*\/?\s*>/i.test(rootRelationshipXml)) throw new Error("DOCX_PACKAGE_TYPE");
  const relationships = entries.get("word/_rels/document.xml.rels");
  if (relationships && /TargetMode\s*=\s*["']External["']/i.test(relationships.toString("utf8"))) throw new Error("DOCX_EXTERNAL_RELATIONSHIP");
  const xml = document.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("DOCX_XML_ENTITY");
  const tables = Array.from(xml.matchAll(/<w:tbl(?:\s[^>]*)?>([\s\S]*?)<\/w:tbl>/g), (match) => parseTable(match[1]));
  if (tables.length !== 3 || tables[0].length !== 1 || tables[0][0].length !== 2 || tables[0][0][0] !== "Name / Spielname") throw new Error("DOCX_TEMPLATE");
  const owner = tables[0][0][1].trim();
  if (!owner || owner.length > 40) throw new Error("DOCX_OWNER");
  const first = parseQuestionTable(tables[1], false);
  const second = parseQuestionTable(tables[2], true);
  return [first, second].filter(Boolean).map((question) => ({ ...question, owner }));
}

module.exports = { parseDocx, unzip };
