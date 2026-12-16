// Everything needed to post a role on LinkedIn by hand: the apply link, the fields of LinkedIn's "post a job" form,
// Nothing here talks to LinkedIn.

export const POST_JOB_URL = 'https://www.linkedin.com/talent/post-a-job';

export const experienceLabel = (min, max) => {
  if (min == null) return '';
  if (max == null) return `${min}+ years`;
  if (max === 0) return 'Fresher';
  return min === max ? `${min} years` : `${min}-${max} years`;
};

/** The public apply page. `source` marks where visitors came from, so applications show "LinkedIn" as their source. */
export const applyLink = (roleId, source) => `${window.location.origin}/jobs/${roleId}${source ? `?utm_source=${source}` : ''}`;

const list = (items = []) => items.filter(Boolean).map((t) => `• ${t}`).join('\n');
const section = (title, items) => (items?.length ? `${title}\n${list(items)}` : '');

/** The job description as plain text for LinkedIn's description box. */
export function descriptionText(body = {}) {
  return [
    body.introTitle && body.intro?.length ? `${body.introTitle}\n${body.intro.join('\n\n')}` : (body.intro || []).join('\n\n'),
    section('What you will do', body.responsibilities),
    section('What you bring', body.mustHaves),
    section('Good to have', body.goodToHave),
    body.mindset?.points?.length ? section(body.mindset.intro || 'How we work', body.mindset.points) : '',
  ].filter(Boolean).join('\n\n');
}

const workplace = (location = '') => (/remote/i.test(location) ? 'Remote' : /hybrid/i.test(location) ? 'Hybrid' : 'On-site');

/** The fields of LinkedIn's "post a job" form, in the order the form asks for them. */
export function listingFields(role, body, link) {
  const skills = String(role.must_haves || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10).join(', ');
  return [
    { label: 'Job title', value: role.title },
    { label: 'Workplace type', value: workplace(role.location), hint: 'On-site, Hybrid or Remote. Check it matches.' },
    { label: 'Job location', value: String(role.location || '').replace(/\s*[·|,-]\s*(hybrid|remote|on-?site)\s*$/i, '') },
    { label: 'Job type', value: 'Contract-based full-time' },
    { label: 'Description', value: descriptionText(body), long: true },
    { label: 'Skills', value: skills, hint: 'LinkedIn takes up to 10.' },
    { label: 'How people apply', value: 'Receive applicants on an external website', hint: 'Choose this option on LinkedIn.' },
    { label: 'Apply link', value: link },
  ].filter((f) => f.value);
}

/** Copy text to the clipboard. Returns true when it worked. Falls back to a hidden textarea where the clipboard API is blocked. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}
