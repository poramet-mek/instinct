#!/usr/bin/env node
// Turns a report draft in Markdown into a Word file that looks like an earlier report, and back.
//   read <file.docx>                                    the report as a Markdown draft
//   fill <draft.md> --out <new.docx> [--template <earlier.docx>]
//   update <draft.md> --file <report.docx> [--remove "<project>"]   writes the draft into a report that exists. What the
//                                                       draft does not change stays byte for byte, pictures included.
//   period [--from YYYY-MM-DD --to YYYY-MM-DD]          the dates to write. Default: Monday to Friday of this week
// A draft is a table of fields, then "## <project>", "### <section>", "- item" and "  - sub-item". At the end of a project,
// "#### <title>" and lines of "![caption](picture file)" make a table of screenshots. "read" shows what is no item, such as
// pictures already in the file, on lines that start with ">". They are there to be seen: "fill" and "update" skip them.
// One file, no dependencies, so a generated report skill can carry its own copy.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const fail = (message) => { console.error(message); process.exit(1); };
const DOC = "word/document.xml";
const RELS = "word/_rels/document.xml.rels";

// ---- zip: entries keep their compressed bytes, so a part nobody touched is copied as it was.

function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a .docx file");
  const entries = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i--) {
    const nameLength = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    entries.set(buf.toString("utf8", at + 46, at + 46 + nameLength), {
      method: buf.readUInt16LE(at + 10), crc: buf.readUInt32LE(at + 16), size: buf.readUInt32LE(at + 24),
      data: buf.subarray(start, start + buf.readUInt32LE(at + 20)),
    });
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return entries;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function part(text) {
  const raw = Buffer.from(text, "utf8");
  return { method: 8, crc: crc32(raw), size: raw.length, data: zlib.deflateRawSync(raw) };
}
const text = (entries, name) => {
  const e = entries.get(name);
  return e ? (e.method ? zlib.inflateRawSync(e.data) : e.data).toString("utf8") : "";
};

function zip(entries) {
  const out = [], central = [];
  let offset = 0;
  for (const [name, e] of entries) {
    const n = Buffer.from(name, "utf8");
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0); shared.writeUInt16LE(0x800, 2); shared.writeUInt16LE(e.method, 4);
    shared.writeUInt16LE(0x21, 8); shared.writeUInt32LE(e.crc, 10); shared.writeUInt32LE(e.data.length, 14);
    shared.writeUInt32LE(e.size, 18); shared.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    out.push(Buffer.from("PK\x03\x04", "latin1"), shared, n, e.data);
    central.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), shared, tail, n);
    offset += 30 + n.length + e.data.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.size, 8); end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...out, dir, end]);
}

// ---- xml: enough to cut a Word body into its blocks.

// The direct children of an element, each as { tag, xml }.
function children(xml) {
  const out = [];
  let depth = -1, start = 0;
  for (const m of xml.matchAll(/<(\/?)([\w:]+)(?:"[^"]*"|[^">])*?(\/?)>/g)) {
    const opens = !m[1], closes = Boolean(m[1] || m[3]);
    if (opens && ++depth === 1) start = m.index;
    if (closes && depth-- === 1) out.push({ tag: m[2], xml: xml.slice(start, m.index + m[0].length) });
  }
  return out;
}
const unescape = (s) => s.replace(/&(lt|gt|quot|apos|amp|#x?[0-9a-fA-F]+);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e] ?? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plain = (xml) => unescape([...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)(?: [^>]*)?\/>/g)].map((m) => (m[2] ? " " : m[1])).join("")).replace(/\s+/g, " ").trim();
const inner = (xml, tag) => xml.match(new RegExp(`<${tag}(?: [^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? "";
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A body block with its role. Word numbers its style ids by language, so the role comes from the style's name.
function blocks(entries) {
  const styles = new Map([...text(entries, "word/styles.xml").matchAll(/<w:style [^>]*w:styleId="([^"]+)"[^>]*>[\s\S]*?<w:name w:val="([^"]+)"/g)].map((m) => [m[1], m[2].toLowerCase()]));
  const doc = text(entries, DOC);
  const from = doc.indexOf("<w:body>"), to = doc.lastIndexOf("</w:body>");
  if (from < 0 || to < 0) throw new Error("the Word file has no body");
  const list = children(doc.slice(from, to + 9)).map(({ tag, xml }) => {
    const style = styles.get(xml.match(/<w:pStyle w:val="([^"]+)"/)?.[1]) || "";
    const role = tag !== "w:p" ? tag : style === "heading 2" ? "project" : style === "heading 3" ? "section" : /<w:numPr>/.test(xml) || style.startsWith("list") ? "item" : "text";
    return { role, xml, text: tag === "w:p" ? plain(xml) : "", level: Number(xml.match(/<w:ilvl w:val="(\d+)"/)?.[1] || 0) };
  });
  return { head: doc.slice(0, from + 8), list, tail: doc.slice(to) };
}
const rowsOf = (table) => children(table).filter((c) => c.tag === "w:tr").map((r) => ({ ...r, cells: children(r.xml).filter((c) => c.tag === "w:tc") }));

// ---- the report, the same shape from Markdown and from Word: { fields: [[label, value]], projects: [{ title, sections: [{ title, items: [{ text, level }], extras: [text] }], shots: [{ title, pictures: [{ caption, file }] }] }] }

function parse(markdown) {
  const report = { fields: [], projects: [] };
  markdown.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, i) => {
    const project = report.projects.at(-1), section = project?.sections.at(-1);
    const bad = (why) => { throw new Error(`draft line ${i + 1}: ${why}: ${line.trim()}`); };
    let m;
    if (!line.trim() || /^\|[\s|:-]*\|\s*$/.test(line) || /^\s*>/.test(line)) return;
    if ((m = line.match(/^<!-- read from (\w+) -->/))) { report.from = m[1]; return; }
    if ((m = line.match(/^\|([^|]+)\|([^|]*)\|\s*$/))) return project ? bad("the field table comes before the first project") : report.fields.push([m[1].trim(), m[2].trim()]);
    if ((m = line.match(/^## +(.+)$/))) return report.projects.push({ title: m[1].trim(), sections: [], shots: [] });
    if ((m = line.match(/^### +(.+)$/))) return !project ? bad("a section needs a project above it") : project.shots.length ? bad("screenshots come after the last section") : project.sections.push({ title: m[1].trim(), items: [], extras: [] });
    if ((m = line.match(/^#### +(.+)$/))) return section ? project.shots.push({ title: m[1].trim(), pictures: [] }) : bad("screenshots need a section above them");
    if ((m = line.match(/^!\[([^\]]*)\]\((.+)\)\s*$/))) return project?.shots.length ? project.shots.at(-1).pictures.push({ caption: m[1].trim(), file: m[2].trim() }) : bad("a picture needs a \"#### \" title above it");
    if ((m = line.match(/^(\s*)[-*](?: +(.*))?$/))) return !section ? bad("an item needs a section above it") : project.shots.length ? bad("items come before the screenshots") : m[2]?.trim() && section.items.push({ text: m[2].trim().replace(/\s+/g, " "), level: m[1].length >= 2 ? 1 : 0 });
    bad("not a field row, a heading, or a list item");
  });
  if (!report.projects.length) throw new Error("the draft has no project: start one with \"## \"");
  return report;
}
const print = (r, extras = false) => [
  ...(r.fields.length ? ["| | |", "|---|---|", ...r.fields.map(([k, v]) => `| ${k} | ${v} |`), ""] : []),
  ...r.projects.flatMap((p) => [`## ${p.title}`, "", ...p.sections.flatMap((s) => [`### ${s.title}`, "", ...s.items.map((x) => `${"  ".repeat(x.level)}- ${x.text}`), ...(s.items.length ? [""] : []), ...(extras && s.extras.length ? [...s.extras.map((x) => `> ${x}`), ""] : [])])]),
].join("\n");

// One line on a block that is no item: a caption, a table, pictures.
const pictures = (xml) => xml.split(/<w:drawing[ >]|<w:pict[ >]/).length - 1;
function describe(b) {
  const n = pictures(b.xml), words = b.role === "w:tbl" ? children(b.xml).filter((c) => c.tag === "w:tr").flatMap((r) => children(r.xml).filter((c) => c.tag === "w:tc").map((c) => plain(c.xml))).filter(Boolean).join(" | ") : b.text;
  const tag = [b.role === "w:tbl" ? "table" : "", n ? `${n} picture${n > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
  return [tag && `[${tag}]`, words].filter(Boolean).join(" ");
}

function read(entries) {
  const report = { fields: [], projects: [] };
  for (const b of blocks(entries).list) {
    const project = report.projects.at(-1), section = project?.sections.at(-1);
    if (b.role === "w:tbl" && !project) for (const { cells } of rowsOf(b.xml)) { if (cells.length > 1) report.fields.push([plain(cells[0].xml), plain(cells[1].xml)]); }
    else if (b.role === "project") report.projects.push({ title: b.text, sections: [], shots: [] });
    else if (b.role === "section" && project) project.sections.push({ title: b.text, items: [], extras: [] });
    else if (section && b.role === "item") { if (b.text) section.items.push({ text: b.text, level: Math.min(b.level, 1) }); if (pictures(b.xml)) section.extras.push(describe(b)); }
    else if (section && b.role !== "w:sectPr" && describe(b)) section.extras.push(describe(b));
  }
  return report;
}

// ---- fill

// The run look of a paragraph. The script flags go, because Word picks the font for each letter by itself.
const runLook = (xml) => {
  const run = xml.match(/<w:r(?: [^>]*)?>(?:(?!<\/w:r>)[\s\S])*?<w:t[ >]/)?.[0];
  const look = run ? inner(run, "w:rPr") : inner(inner(xml, "w:pPr"), "w:rPr");
  return look.replace(/<w:cs\/>|<w:(ins|del)(?: [^>]*)?\/>| w:hint="[^"]*"/g, "");
};
const makeParagraph = (like, value, { level, look = runLook(like) } = {}) => {
  let props = inner(like, "w:pPr").replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/, "");
  if (level !== undefined) props = props.replace(/<w:ilvl w:val="\d+"\/>/, `<w:ilvl w:val="${level}"/>`);
  return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ""}${value ? `<w:r>${look ? `<w:rPr>${look}</w:rPr>` : ""}<w:t xml:space="preserve">${escape(value)}</w:t></w:r>` : ""}</w:p>`;
};

function fillTable(table, fields) {
  const left = new Map(fields.map(([k, v]) => [k.toLowerCase(), [k, v]]));
  let out = table;
  for (const { xml, cells } of rowsOf(table)) {
    if (cells.length < 2) continue;
    const label = plain(cells[0].xml);
    const field = left.get(label.toLowerCase());
    // A field left as it was carries the last report's date into this one.
    if (!field) throw new Error(`the draft gives no value for "${label}", which the template has`);
    left.delete(label.toLowerCase());
    if (plain(cells[1].xml) === field[1]) continue;
    const [first, ...more] = children(cells[1].xml).filter((c) => c.tag === "w:p");
    let cell = cells[1].xml;
    for (const p of more) cell = cell.replace(p.xml, () => "");
    cell = cell.replace(first.xml, () => makeParagraph(first.xml, field[1]));
    out = out.replace(xml, () => xml.replace(cells[1].xml, () => cell));
  }
  if (left.size) throw new Error(`the template has no field "${[...left.values()].map(([k]) => k).join('", "')}"`);
  return out;
}

function fill(entries, report) {
  const { head, list, tail } = blocks(entries);
  const firstProject = list.findIndex((b) => b.role === "project");
  if (firstProject < 0) throw new Error("the template has no project heading in the style Heading 2");
  const projects = [];
  let section = null;
  for (const b of list.slice(firstProject)) {
    if (b.role === "project") { projects.push({ ...b, sections: [], gap: [] }); section = null; }
    else if (b.role === "section") { section = { ...b, items: [] }; projects.at(-1).sections.push(section); }
    else if (b.role === "item") section?.items.push(b);
    else if (b.role === "text" && !b.text && !/<w:drawing|<w:pict/.test(b.xml)) projects.at(-1).gap.push(b.xml);
  }
  const allSections = projects.flatMap((p) => p.sections), allItems = allSections.flatMap((s) => s.items);
  if (!allItems.length) throw new Error("the template has no list item under a Heading 3 section");
  const anyLook = [...allItems.filter((x) => x.text), ...allItems].map((x) => runLook(x.xml)).find(Boolean) || "";
  const notes = [], body = [], media = mediaOf(entries);
  report.projects.forEach((p, i) => {
    const like = projects[Math.min(i, projects.length - 1)];
    if (i) body.push(...(projects.length > 1 ? projects[0].gap : [makeParagraph("<w:p/>", "")]).slice(0, 2));
    body.push(makeParagraph(like.xml, p.title));
    for (const s of p.sections) {
      const twins = [...like.sections, ...allSections].filter((x) => same(x.text, s.title));
      if (!twins.length) notes.push(`"${s.title}" is not a section of the template`);
      body.push(makeParagraph((twins[0] || allSections[0]).xml, s.title));
      const items = [...twins.flatMap((x) => x.items), ...allItems];
      const item = items.find((x) => x.level === 0) || items[0];
      const look = (twins.flatMap((x) => x.items).find((x) => x.text) && runLook(twins.flatMap((x) => x.items).find((x) => x.text).xml)) || anyLook;
      for (const x of s.items.length ? s.items : [{ text: "", level: 0 }]) body.push(makeParagraph(item.xml, x.text, { level: x.level, look }));
    }
    for (const shot of p.shots) body.push(media.shots(shot, anyLook));
  });
  const before = list.slice(0, firstProject), table = before.findIndex((b) => b.role === "w:tbl");
  if (table < 0 && report.fields.length) throw new Error("the template has no field table, and the draft has one");
  const top = before.map((b, i) => (i === table ? fillTable(b.xml, report.fields) : b.xml));
  const page = list.at(-1).role === "w:sectPr" ? list.at(-1).xml : "";
  const doc = head + top.join("") + body.join("") + page + tail;

  return { entries: media.finish(doc), notes };
}

// ---- pictures

function sizeOf(buf, file) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { ext: "png", w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.readUInt16BE(0) === 0xffd8) {
    for (let at = 2; at + 9 < buf.length; at += 2 + buf.readUInt16BE(at + 2)) {
      const mark = buf[at + 1];
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { ext: "jpeg", w: buf.readUInt16BE(at + 7), h: buf.readUInt16BE(at + 5) };
    }
  }
  throw new Error(`${file} is not a PNG or JPEG picture`);
}

// Adds pictures to a copy of the parts, and drops the ones the finished document no longer shows.
function mediaOf(entries) {
  const out = new Map(entries), before = text(entries, DOC);
  let rels = text(entries, RELS), types = text(entries, "[Content_Types].xml");
  let id = Math.max(0, ...[...before.matchAll(/<wp:docPr [^>]*?id="(\d+)"/g)].map((m) => Number(m[1])));
  const page = (tag, side) => Number(before.match(new RegExp(`<w:${tag} [^>]*?w:${side}="(\\d+)"`))?.[1]);
  const room = page("pgSz", "w") - page("pgMar", "left") - page("pgMar", "right") || 8640;
  const embed = (file) => {
    const raw = fs.readFileSync(file), size = sizeOf(raw, file);
    let n = 1;
    while (out.has(`word/media/shot${n}.${size.ext}`)) n++;
    while (rels.includes(`"rIdShot${n}"`)) n++;
    out.set(`word/media/shot${n}.${size.ext}`, { method: 0, crc: crc32(raw), size: raw.length, data: raw });
    rels = rels.replace("</Relationships>", `<Relationship Id="rIdShot${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/shot${n}.${size.ext}"/></Relationships>`);
    if (!new RegExp(`Extension="${size.ext}"`, "i").test(types)) types = types.replace(/<Types[^>]*>/, (t) => `${t}<Default Extension="${size.ext}" ContentType="image/${size.ext}"/>`);
    return { ...size, rel: `rIdShot${n}` };
  };
  // A title, then a table: two wide pictures in a row, or four tall ones, each with its caption under it.
  const shots = ({ title, pictures: list }, look) => {
    if (!list.length) throw new Error(`"${title}" has no picture under it`);
    const found = list.map((p) => ({ ...p, ...embed(p.file) }));
    const cols = Math.min(list.length, found.filter((p) => p.h > p.w).length * 2 > found.length ? 4 : 2), width = Math.floor(room / cols);
    const small = look.replace(/<w:szCs? [^>]*\/>/g, "") + '<w:sz w:val="24"/><w:szCs w:val="24"/>', bold = look.replace(/<w:b\/>|<w:bCs\/>/g, "").replace(/(<w:rFonts [^>]*\/>)?/, (f) => `${f}<w:b/><w:bCs/>`);
    const cell = (p) => {
      const cx = (width - 144) * 635, cy = Math.round((cx * p.h) / p.w), n = ++id, name = escape(p.caption).replace(/"/g, "&quot;");
      const drawing = `<w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}" descr="${name}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Picture ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${p.rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="6350"><a:solidFill><a:srgbClr val="BFBFBF"/></a:solidFill></a:ln></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:keepNext/><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:r>${drawing}</w:r></w:p><w:p><w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr>${small}</w:rPr><w:t xml:space="preserve">${escape(p.caption)}</w:t></w:r></w:p></w:tc>`;
    };
    const rows = [];
    for (let i = 0; i < found.length; i += cols) rows.push(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${found.slice(i, i + cols).map(cell).join("")}${`<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`.repeat(Math.max(0, i + cols - found.length))}</w:tr>`);
    return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/></w:pPr><w:r><w:rPr>${bold}</w:rPr><w:t xml:space="preserve">${escape(title)}</w:t></w:r></w:p><w:tbl><w:tblPr><w:tblW w:w="${width * cols}" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>${rows.join("")}</w:tbl><w:p/>`;
  };
  const finish = (doc) => {
    const others = [...entries.keys()].filter((n) => n.endsWith(".rels") && n !== RELS).map((n) => text(entries, n)).join("");
    for (const [rel] of rels.matchAll(/<Relationship [^>]*\/>/g)) {
      const rid = rel.match(/ Id="([^"]+)"/)?.[1], target = rel.match(/ Target="([^"]+)"/)?.[1] || "";
      if (!/\/image"/.test(rel) || doc.includes(`"${rid}"`)) continue;
      rels = rels.replace(rel, "");
      if (!others.includes(target) && !rels.includes(`"${target}"`)) out.delete(target.startsWith("/") ? target.slice(1) : `word/${target}`);
    }
    out.set(DOC, part(doc));
    if (rels) out.set(RELS, part(rels));
    out.set("[Content_Types].xml", part(types));
    return out;
  };
  return { shots, finish };
}

// ---- update

// Writes the draft into the report itself. A paragraph whose text did not change is kept as it is, and so is
// everything that is no item: pictures, tables, captions, empty lines.
function update(entries, report, remove = []) {
  const { head, list, tail } = blocks(entries);
  const media = mediaOf(entries), notes = [];
  const top = [], projects = [];
  let page = "";
  for (const b of list) {
    const project = projects.at(-1), section = project?.sections.at(-1);
    if (b.role === "w:sectPr") page = b.xml;
    else if (b.role === "project") projects.push({ ...b, intro: [], sections: [] });
    else if (!project) top.push(b);
    else if (b.role === "section") project.sections.push({ ...b, items: [], end: [] });
    else if (!section) project.intro.push(b.xml);
    else if (b.role === "item") { if (section.items.length) section.items.at(-1).after = section.end; else section.start = section.end; section.end = []; section.items.push({ ...b, after: [] }); }
    else section.end.push(b);
  }
  if (!projects.length) throw new Error("the report has no project heading in the style Heading 2");
  const allSections = projects.flatMap((p) => p.sections), allItems = allSections.flatMap((s) => s.items);
  if (!allItems.length) throw new Error("the report has no list item under a Heading 3 section");
  const anyLook = [...allItems.filter((x) => x.text), ...allItems].map((x) => runLook(x.xml)).find(Boolean) || "";
  for (const p of projects) {
    if (report.projects.some((x) => same(x.title, p.text)) || remove.some((x) => same(x, p.text))) continue;
    throw new Error(`the draft leaves out "${p.text}", which the report has. Put it back, or pass --remove "${p.text}"`);
  }
  const body = [];
  for (const p of report.projects) {
    const old = projects.find((x) => same(x.text, p.title)), like = old || projects.at(-1);
    if (!old && body.length && !/^<w:p(?: [^>]*)?\/>$|^<w:p(?: [^>]*)?>(?:(?!<w:t[ >]).)*<\/w:p>$/s.test(body.at(-1))) body.push("<w:p/>");
    body.push(old && old.text === p.title ? old.xml : makeParagraph(like.xml, p.title), ...(old?.intro || []));
    const missing = old?.sections.find((s) => !p.sections.some((x) => same(x.title, s.text)));
    if (missing) throw new Error(`the draft leaves out the section "${missing.text}" of "${p.title}"`);
    p.sections.forEach((s, at) => {
      const now = old?.sections.find((x) => same(x.text, s.title));
      const twins = [now, ...like.sections, ...allSections].filter((x) => x && same(x.text, s.title));
      if (!twins.length) notes.push(`"${s.title}" is not a section of the report yet`);
      body.push(now && now.text === s.title ? now.xml : makeParagraph((twins[0] || allSections[0]).xml, s.title));
      const known = twins.flatMap((x) => x.items), sample = [...known, ...allItems].find((x) => x.level === 0) || allItems[0];
      const look = runLook((known.find((x) => x.text) || { xml: "" }).xml) || anyLook;
      const left = [...(now?.items || [])];
      body.push(...(now?.start || []).map((x) => x.xml));
      for (const x of s.items.length ? s.items : [{ text: "", level: 0 }]) {
        const i = left.findIndex((o) => o.text === x.text && Math.min(o.level, 1) === x.level);
        const kept = i < 0 ? null : left.splice(i, 1)[0];
        body.push(kept ? kept.xml : makeParagraph(sample.xml, x.text, { level: x.level, look }), ...(kept?.after || []).map((b) => b.xml));
      }
      // Pictures under or inside an item that changed move to the end of the section. They are never dropped.
      const rest = left.flatMap((o) => [...(pictures(o.xml) ? [{ role: "text", text: "", xml: o.xml }] : []), ...o.after]);
      let end = [...rest, ...(now?.end || [])];
      if (at === p.sections.length - 1) {
        const news = [];
        for (const shot of p.shots) {
          const i = end.findIndex((b) => b.role === "text" && same(b.text, shot.title));
          const xml = { role: "shots", xml: media.shots(shot, look) };
          if (i < 0) news.push(xml); else { end.splice(i, end[i + 1]?.role === "w:tbl" ? 2 : 1, xml); notes.push(`replaced the pictures of "${shot.title}"`); }
        }
        let cut = end.length;
        while (cut && end[cut - 1].role === "text" && !describe(end[cut - 1])) cut--;
        end = [...end.slice(0, cut), ...news, ...end.slice(cut)];
      }
      body.push(...end.map((b) => b.xml));
    });
  }
  const table = top.findIndex((b) => b.role === "w:tbl");
  if (table < 0 && report.fields.length) throw new Error("the report has no field table, and the draft has one");
  const start = top.map((b, i) => (i === table ? fillTable(b.xml, report.fields) : b.xml)).join("");
  return { entries: media.finish(head + start + body.join("") + page + tail), notes };
}

// ---- the default look, for a first report with no earlier one to copy.

function defaultTemplate(fields) {
  const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const type = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", mime = "application/vnd.openxmlformats-officedocument.wordprocessingml";
  const line = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`;
  const cell = (width, value, shade) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ""}</w:tcPr><w:p><w:r><w:rPr><w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr><w:t>${escape(value)}</w:t></w:r></w:p></w:tc>`;
  const table = fields.length ? `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(line).join("")}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="7000"/></w:tblGrid>${fields.map(([k]) => `<w:tr>${cell(2000, k, true)}${cell(7000, "-")}</w:tr>`).join("")}</w:tbl><w:p/>` : "";
  const style = (id, name, props, look, based = true) => `<w:style w:type="paragraph"${based ? "" : ' w:default="1"'} w:styleId="${id}"><w:name w:val="${name}"/>${based ? '<w:basedOn w:val="Normal"/>' : ""}<w:qFormat/><w:pPr>${props}</w:pPr><w:rPr>${look}</w:rPr></w:style>`;
  const level = (i, format, mark, left, extra = "") => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/>${extra}<w:lvlText w:val="${mark}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${left}" w:hanging="${left ? 360 : 0}"/></w:pPr></w:lvl>`;
  const parts = {
    "[Content_Types].xml": `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${mime}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${mime}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${mime}.numbering+xml"/></Types>`,
    "_rels/.rels": `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${type}/officeDocument" Target="word/document.xml"/></Relationships>`,
    [DOC]: `${xml}<w:document ${w}><w:body>${table}<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr></w:p><w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr></w:p><w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    [RELS]: `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${type}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${type}/numbering" Target="numbering.xml"/></Relationships>`,
    "word/styles.xml": `${xml}<w:styles ${w}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="TH SarabunPSK" w:hAnsi="TH SarabunPSK" w:eastAsia="TH SarabunPSK" w:cs="TH SarabunPSK"/><w:sz w:val="28"/><w:szCs w:val="28"/><w:lang w:val="en-US" w:bidi="th-TH"/></w:rPr></w:rPrDefault></w:docDefaults>${style("Normal", "Normal", "", "", false)}${style("Heading2", "heading 2", `<w:keepNext/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr><w:spacing w:before="200" w:after="60"/><w:outlineLvl w:val="1"/>`, '<w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/>')}${style("Heading3", "heading 3", '<w:keepNext/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr><w:spacing w:before="160"/><w:outlineLvl w:val="2"/>', '<w:b/><w:bCs/><w:sz w:val="32"/><w:szCs w:val="32"/>')}${style("ListParagraph", "List Paragraph", "<w:contextualSpacing/>", "")}</w:styles>`,
    // The project heading is a silent first level, so the section numbers start again at 1 for each project.
    "word/numbering.xml": `${xml}<w:numbering ${w}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>${level(0, "none", "", 0, '<w:suff w:val="nothing"/>')}${level(1, "decimal", "%2.", 360)}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, "bullet", "•", 720)}${level(1, "bullet", "–", 1080)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num></w:numbering>`,
  };
  return new Map(Object.entries(parts).map(([name, body]) => [name, part(body)]));
}

// ---- period

function period(from, to) {
  const at = (s) => { const d = new Date(`${s}T00:00:00`); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) ? d : fail(`"${s}" is not a date: use YYYY-MM-DD`); };
  let a, b;
  if (from || to) { a = at(String(from || to)); b = at(String(to || from)); } else {
    a = new Date(); a.setDate(a.getDate() - ((a.getDay() + 6) % 7));
    b = new Date(a); b.setDate(a.getDate() + 4);
  }
  if (b < a) fail("--to is before --from");
  const two = (n) => String(n).padStart(2, "0"), iso = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const days = iso(a) === iso(b) ? two(a.getDate()) : `${two(a.getDate())} – ${two(b.getDate())}`;
  const month = (lang) => new Intl.DateTimeFormat(lang, { month: "long" }).format(b);
  return `from ${iso(a)}\nto   ${iso(b)}\nth   ${days} ${month("th-TH")} ${b.getFullYear() + 543}\nen   ${days} ${month("en-US")} ${b.getFullYear()}`;
}

function main([command, ...rest]) {
  const o = {}, files = [];
  for (let i = 0; i < rest.length; i++) { if (rest[i].startsWith("--")) o[rest[i].slice(2)] = rest[++i]; else files.push(rest[i]); }
  const stamp = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  // The finished file has to say what the draft says, or it is not written.
  const checked = (done, report) => {
    const bytes = zip(done.entries), back = read(unzip(bytes)), all = plain(text(done.entries, DOC));
    if (print(back) !== print(report)) fail(`The Word file would not say what the draft says, so nothing was written. It would read:\n\n${print(back)}`);
    for (const shot of report.projects.flatMap((p) => p.shots)) if (!all.includes(shot.title)) fail(`"${shot.title}" did not reach the Word file, so nothing was written.`);
    return bytes;
  };
  const summary = (report, notes) => {
    for (const p of report.projects) console.log(`  ${p.title}: ${p.sections.map((s) => `${s.title} ${s.items.length}`).join(", ")}${p.shots.map((x) => `, ${x.title}: ${x.pictures.length} pictures`).join("")}`);
    for (const n of notes) console.log(`note: ${n}`);
  };
  if (command === "period") return console.log(period(o.from, o.to));
  if (command === "read" && files[0]) { const bytes = fs.readFileSync(files[0]); return console.log(`<!-- read from ${stamp(bytes)} -->\n${print(read(unzip(bytes)), true)}`); }
  if (command === "update" && files[0] && o.file) {
    const report = parse(fs.readFileSync(files[0], "utf8")), now = fs.readFileSync(o.file);
    if (report.from !== stamp(now)) fail(`${report.from ? "The report changed after this draft was read from it" : "This draft was not read from the report"}. Nothing was written. Run read on it again, put your changes into that text, and keep its first line.`);
    const lock = path.join(path.dirname(o.file), `~$${path.basename(o.file).slice(2)}`);
    if (fs.existsSync(lock)) fail("The report is open in Word. Nothing was written: ask its owner to save and close it, then run read again.");
    const done = update(unzip(now), report, o.remove ? [o.remove] : []);
    const bytes = checked(done, report);
    const dir = path.join(process.env.INSTINCT_HOME || path.join(os.homedir(), ".instinct"), "report-backups");
    const backup = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")} ${path.basename(o.file)}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(backup, now, { flag: "wx" });
    if (stamp(fs.readFileSync(o.file)) !== stamp(now)) fail("The report changed a moment ago. Nothing was written. Run read on it again.");
    fs.writeFileSync(o.file, bytes);
    console.log(`updated ${o.file}\nbackup ${backup}`);
    return summary(report, done.notes);
  }
  if (command !== "fill" || !files[0] || !o.out) fail("Usage: report-docx.mjs read <file.docx> | fill <draft.md> --out <new.docx> [--template <earlier.docx>] | update <draft.md> --file <report.docx> [--remove \"<project>\"] | period [--from YYYY-MM-DD --to YYYY-MM-DD]");
  if (fs.existsSync(o.out)) fail(`${o.out} already exists. Nothing was written: pick another name, or let its owner move it.`);
  const report = parse(fs.readFileSync(files[0], "utf8"));
  const done = fill(o.template ? unzip(fs.readFileSync(o.template)) : defaultTemplate(report.fields), report);
  const bytes = checked(done, report);
  fs.mkdirSync(path.dirname(path.resolve(o.out)), { recursive: true });
  fs.writeFileSync(o.out, bytes, { flag: "wx" });
  console.log(`wrote ${o.out}`);
  summary(report, o.template ? done.notes : []);
}

// A linked skills folder names this file by another path, so compare the real ones.
const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) {
  try { main(process.argv.slice(2)); } catch (err) { fail(err.message); }
}
