const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function tempDatabase() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "quiz-among-friends-"));
  return { directory, databasePath: path.join(directory, "quiz.db") };
}

function syntheticQuestion(owner = "Alex", index = 1) {
  return {
    owner,
    text: `Synthetische Frage ${index}?`,
    answers: [
      { text: `Richtig ${index}`, correct: true },
      { text: `Falsch A ${index}`, correct: false },
      { text: `Falsch B ${index}`, correct: false },
      { text: `Falsch C ${index}`, correct: false }
    ]
  };
}

function zip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const nameBuffer = Buffer.from(name);
    const data = Buffer.from(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    localParts.push(local, nameBuffer, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function packageDocx(documentXml, options = {}) {
  const mainType = options.mainType || "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
  const contentTypes = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="${mainType}"/>${options.extraContentTypes || ""}</Types>`;
  const rootRelationships = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${options.documentTarget || "word/document.xml"}"/></Relationships>`;
  return zip({ "[Content_Types].xml": contentTypes, "_rels/.rels": rootRelationships, "word/document.xml": documentXml, "word/_rels/document.xml.rels": options.relationships || "<Relationships/>", ...(options.extraEntries || {}) });
}

function docx(owner, first, second, relationships = "", options = {}) {
  const esc = (value) => String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cell = (value) => `<w:tc><w:p><w:r><w:t>${esc(value)}</w:t></w:r></w:p></w:tc>`;
  const table = (rows) => `<w:tbl>${rows.map(([label, value]) => `<w:tr>${cell(label)}${cell(value)}</w:tr>`).join("")}</w:tbl>`;
  const rows = (question = {}) => [
    ["Frage", question.text],
    ["Richtige Antwort", question.correct],
    ["Falsche Antwort 1", question.false1],
    ["Falsche Antwort 2", question.false2],
    ["Falsche Antwort 3", question.false3]
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${table([["Name / Spielname", owner]])}${table(rows(first))}${table(rows(second))}</w:body></w:document>`;
  return packageDocx(xml, { ...options, relationships });
}

module.exports = { tempDatabase, syntheticQuestion, docx, zip, packageDocx };
