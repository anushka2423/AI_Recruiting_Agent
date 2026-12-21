/** Server copy of the client JD export: builds the job description as a PDF (no libraries) so it can be attached to emails. Keep in step with client/src/features/roles/jd/exportJd.js. */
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
    meta: `${b.tagline ? `${b.tagline} · ` : ''}${role.team} · ${role.level}`,
    // "What We Look For" has no content of its own: keep it when a list under it will show.
    rows: rows.filter(([h, v]) => has(v) || (h === 'What We Look For' && (has(b.mustHaves) || has(b.goodToHave)))),
  };
}

function makePdf(f) {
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

/** The approved job description as a PDF: { name, buffer }. */
export async function jdPdf(role, body) {
  const file = jdFile(role, { body });
  const blob = makePdf(file);
  return { name: `${role.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-job-description.pdf`, buffer: Buffer.from(await blob.arrayBuffer()) };
}
