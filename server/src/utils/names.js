/** "Resume_Nisha_Rao-final.pdf" -> "Nisha Rao" */
export function nameFromFilename(filename) {
  const cleaned = filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(resume|cv|final|new)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Applicant';
  return cleaned.split(' ').map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export const safeFilename = (name) => name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
