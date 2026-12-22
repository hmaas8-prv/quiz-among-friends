const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDocx } = require("../src/docx");
const { docx, zip, packageDocx } = require("../test-support/helpers");

const question = { text: "Synthetische Frage?", correct: "Ja", false1: "Nein", false2: "Vielleicht", false3: "Unbekannt" };

test("exact template imports one or two questions", () => {
  const one = parseDocx(docx("Testperson", question, {}));
  assert.equal(one.length, 1);
  assert.equal(one[0].owner, "Testperson");
  assert.equal(one[0].answers.filter((answer) => answer.correct).length, 1);
  const two = parseDocx(docx("Testperson", question, { ...question, text: "Zweite Frage?" }));
  assert.equal(two.length, 2);
});

test("UTF-8 names, questions and answers are preserved exactly", () => {
  const utf8Question = {
    text: "Welches Frühstück wäre für Jörg, Müller und Groß am schönsten?",
    correct: "Äpfel, Öl und süßes Müsli",
    false1: "Brötchen für Bärbel",
    false2: "Grüne Soße",
    false3: "Überraschung ohne Maß"
  };
  const [imported] = parseDocx(docx("Jörg Müller Groß", utf8Question, {}));
  assert.equal(imported.owner, "Jörg Müller Groß");
  assert.equal(imported.text, utf8Question.text);
  assert.deepEqual(imported.answers.map((answer) => answer.text), [utf8Question.correct, utf8Question.false1, utf8Question.false2, utf8Question.false3]);
});

test("incomplete optional question and external relationships are rejected", () => {
  assert.throws(() => parseDocx(docx("Testperson", question, { text: "Nur halb" })), /DOCX_INCOMPLETE/);
  assert.throws(() => parseDocx(docx("Testperson", question, {}, '<Relationships><Relationship TargetMode="External" Target="https://example.invalid"/></Relationships>')), /DOCX_EXTERNAL_RELATIONSHIP/);
});

test("path traversal and malformed archives are rejected", () => {
  assert.throws(() => parseDocx(zip({ "../word/document.xml": "x" })), /DOCX_PATH/);
  assert.throws(() => parseDocx(Buffer.from("not a docx")), /DOCX_/);
  assert.throws(() => parseDocx(Buffer.alloc(2 * 1024 * 1024 + 1)), /DOCX_SIZE/);
});

test("XML entities and duplicate answer texts are rejected", () => {
  const entityXml = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY leak SYSTEM "file:///x">]><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>';
  assert.throws(() => parseDocx(packageDocx(entityXml)), /DOCX_XML_ENTITY/);
  assert.throws(() => parseDocx(docx("Testperson", { ...question, false1: "Ja" }, {})), /DOCX_DUPLICATE_ANSWERS/);
});

test("non-DOCX and macro-enabled OOXML packages are rejected", () => {
  assert.throws(() => parseDocx(docx("Testperson", question, {}, "", { mainType: "application/vnd.ms-word.document.macroEnabled.main+xml" })), /DOCX_PACKAGE_TYPE|DOCX_MACRO/);
  assert.throws(() => parseDocx(docx("Testperson", question, {}, "", { mainType: "application/vndXopenxmlformats-officedocument.wordprocessingml.document.main+xml" })), /DOCX_PACKAGE_TYPE/);
  assert.throws(() => parseDocx(docx("Testperson", question, {}, "", { extraEntries: { "word/vbaProject.bin": "synthetic macro" } })), /DOCX_MACRO/);
  assert.throws(() => parseDocx(zip({ "word/document.xml": "<w:document/>" })), /DOCX_DOCUMENT/);
});
