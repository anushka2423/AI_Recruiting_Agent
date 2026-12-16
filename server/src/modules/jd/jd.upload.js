import { AppError } from '../../lib/errors.js';
import { resumeText } from '../../utils/resumeContact.js';

/** Plain text of an uploaded job description: PDF, Word (.docx) or text. */
export async function uploadedText(file) {
  const name = file.originalname || '';
  const text = /\.txt$/i.test(name) ? file.buffer.toString('utf8') : await resumeText(file.buffer, name);
  const clean = String(text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim();
  if (clean.length < 150) {
    throw new AppError(400, 'unreadable_file', 'We could not read enough text from that file. Scanned PDFs and old .doc files cannot be read: save it as a Word (.docx) or text file and try again, or let the assistant write it.');
  }
  return clean;
}
