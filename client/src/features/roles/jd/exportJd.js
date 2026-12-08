/**
 * Download a job description as PDF or Word (.docx), generated in the browser with no libraries.
 * The DOCX is a minimal valid package (zip with stored entries); the PDF is a simple text document.
 */
const enc = new TextEncoder();

/** Plain structure shared by both formats. */
export function jdFile(role, version) {
  const b = version.body;
  const m = b.mindset || {};
  const intro = b.intro?.length ? b.intro : [b.about].filter(Boolean);
  // Each row is [heading, content, kind]. kind: 'p' = plain paragraphs, 'sub' = smaller heading; default = bullet list.
  const rows = [
    [b.introTitle || 'About the role', intro, 'p'],
    ['What You Will Do', b.responsibilities],
    ['What We Look For', ''],
    ['Must-Have', b.mustHaves, 'sub'],
    ['Good to Have', b.goodToHave, 'sub'],
    ['The Mindset We Hire For', m.intro ? [m.intro] : '', 'p'],
    ['', m.points],
    ['', m.closing, 'p'],
  ];
  const has = (v) => (Array.isArray(v) ? v.length : !!v);
  return {
    title: b.headline || role.title,
    meta: `${b.tagline ? `${b.tagline} · ` : ''}${role.team} · ${role.level} · Version ${version.version}`,
    // "What We Look For" has no content of its own: keep it when a list under it will show.
    rows: rows.filter(([h, v]) => has(v) || (h === 'What We Look For' && (has(b.mustHaves) || has(b.goodToHave)))),
  };
}

function crc32(bytes) {
  let table = crc32.t;
  if (!table) {
    table = crc32.t = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let r = -1;
  for (let i = 0; i < bytes.length; i++) r = table[(r ^ bytes[i]) & 255] ^ (r >>> 8);
  return (r ^ -1) >>> 0;
}

function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = (n) => [n & 255, (n >> 8) & 255];
  const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.data);
    const crc = crc32(data);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0]);
    parts.push(local, name, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(offset)]), name);
    offset += local.length + name.length + data.length;
  }
  const centralSize = central.reduce((a, x) => a + x.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), 0, 0]);
  return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function makeDocx(f) {
  const para = (t, o = {}) =>
    '<w:p><w:pPr>' + (o.b ? '<w:spacing w:before="240" w:after="60"/>' : '<w:spacing w:after="80"/>') + (o.li ? '<w:ind w:left="360" w:hanging="240"/>' : '') + '</w:pPr>' +
    '<w:r><w:rPr>' + (o.b ? '<w:b/>' : '') + (o.sz ? `<w:sz w:val="${o.sz}"/>` : '') + (o.c ? `<w:color w:val="${o.c}"/>` : '') + '</w:rPr>' +
    `<w:t xml:space="preserve">${xml((o.li ? '• ' : '') + t)}</w:t></w:r></w:p>`;
  let body = para(f.title, { b: 1, sz: 40 }) + para(f.meta, { c: '666666' });
  for (const [heading, content, kind] of f.rows) {
    if (heading) body += para(heading, { b: 1, sz: kind === 'sub' ? 22 : 26 });
    const isList = Array.isArray(content) && kind !== 'p';
    for (const x of Array.isArray(content) ? content : content ? [content] : []) body += para(x, { li: isList });
  }
  return zipStore([
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>` },
  ]);
}

export function makePdf(f) {
  const clean = (t) => String(t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[·•]/g, '-').replace(/[^\x20-\x7e]/g, '?');
  const wrap = (t, n) => {
    const out = [];
    let line = '';
    for (const w of clean(t).split(' ')) {
      if ((line + ' ' + w).trim().length > n) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
    }
    if (line) out.push(line);
    return out;
  };
  const items = [{ t: clean(f.title), sz: 20, b: 1, gap: 6 }];
  wrap(f.meta, 95).forEach((l) => items.push({ t: l, sz: 10, gap: 2 }));
  for (const [heading, content, kind] of f.rows) {
    if (heading) items.push({ t: clean(heading), sz: kind === 'sub' ? 11 : 13, b: 1, gap: kind === 'sub' ? 8 : 14 });
    const isList = Array.isArray(content) && kind !== 'p';
    for (const x of Array.isArray(content) ? content : content ? [content] : []) {
      wrap((isList ? '- ' : '') + x, isList ? 88 : 92).forEach((l, i) => items.push({ t: l, sz: 11, ind: isList && i > 0 ? 10 : 0, gap: 3 }));
    }
  }
  const pages = [];
  let cur = [];
  let y = 800;
  for (const it of items) {
    const h = it.sz * 1.3 + it.gap;
    if (y - h < 60) { pages.push(cur); cur = []; y = 800; }
    y -= h;
    cur.push({ ...it, y });
  }
  pages.push(cur);

  const objs = [];
  const add = (x) => { objs.push(x); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const kids = [];
  for (const pg of pages) {
    const content = pg.map((it) => `BT /${it.b ? 'F2' : 'F1'} ${it.sz} Tf ${50 + (it.ind || 0)} ${it.y.toFixed(1)} Td (${it.t.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')}) Tj ET`).join('\n');
    const ci = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${ci} 0 R >>`) + ' 0 R');
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([enc.encode(out)], { type: 'application/pdf' });
}

export function downloadJd(role, version, format) {
  const file = jdFile(role, version);
  const blob = format === 'pdf' ? makePdf(file) : makeDocx(file);
  const name = `${role.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-job-description.${format}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return name;
}
