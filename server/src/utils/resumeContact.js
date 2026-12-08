import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** Plain text of a PDF or DOCX resume. Returns '' for anything it cannot read (including old .doc files). */
export async function resumeText(buffer, filename) {
  try {
    if (/\.pdf$/i.test(filename)) {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      return String((await extractText(pdf, { mergePages: true })).text || '');
    }
    if (/\.docx$/i.test(filename)) {
      const mammoth = require('mammoth');
      return String((await mammoth.extractRawText({ buffer })).value || '');
    }
  } catch (err) { console.error(`[resume] could not read ${filename}: ${String(err.message).slice(0, 120)}`); }
  return '';
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const PHONE = /(?:\+|\(|\b)\d[\d\s().-]{8,17}\d/g;

/** First email and phone number found in resume text: { email, phone }, each null if not found. */
export function findContact(text) {
  const t = String(text || '').slice(0, 20000);
  const email = (t.match(EMAIL) || []).map((e) => e.toLowerCase()).find((e) => !/^(noreply|no-reply|example)@|\.(png|jpg|gif)$/.test(e)) || null;
  let phone = null;
  for (const m of t.match(PHONE) || []) {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 13) continue;
    if (/^(19|20)\d{2}\D+(19|20)\d{2}/.test(m.trim())) continue; // a year range such as 2019 - 2022 2023
    phone = m.replace(/\s+/g, ' ').trim();
    break;
  }
  return { email, phone };
}
