import { resumeText } from './resumeContact.js';

/** Plain text of a TXT, PDF or DOCX file. '' when it cannot be read (scans, old .doc files). */
export async function documentText(buffer, filename) {
  if (/\.txt$/i.test(filename)) return buffer.toString('utf8');
  return resumeText(buffer, filename);
}
