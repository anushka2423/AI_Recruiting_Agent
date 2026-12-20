import { createHash } from 'node:crypto';

/**
 * Stand-in data source. Until a real data provider (Apify) is connected the profiles are SAMPLES generated from the role (marked as samples everywhere).
 * Swap `fetchBatch` in sourcing.service.js for a real provider; the rest of the feature stays as it is.
 */
const FIRST = ['Aarav', 'Ananya', 'Rohan', 'Priya', 'Karthik', 'Meera', 'Vikram', 'Sneha', 'Arjun', 'Isha', 'Nikhil', 'Divya', 'Rahul', 'Pooja', 'Siddharth', 'Neha', 'Aditya', 'Kavya', 'Manish', 'Ritika'];
const LAST = ['Sharma', 'Iyer', 'Nair', 'Gupta', 'Reddy', 'Mehta', 'Das', 'Kulkarni', 'Singh', 'Menon', 'Bose', 'Patil', 'Joshi', 'Rao', 'Verma', 'Khanna', 'Pillai', 'Chopra', 'Desai', 'Bhatt'];
const COMPANIES = ['Northwind Labs', 'Brightpath Systems', 'Cedar Analytics', 'Lumen Works', 'Quartz Software', 'Helio Cloud', 'Bluepine Tech', 'Orbit Data', 'Mosaic AI', 'Kite Digital'];
const CITIES = ['Bengaluru', 'Pune', 'Hyderabad', 'Gurugram', 'Chennai', 'Mumbai', 'Noida', 'Remote, India'];
const EXTRA_SKILLS = ['Python', 'SQL', 'Communication', 'Problem solving', 'Git', 'REST APIs', 'Teamwork', 'Cloud'];

const num = (seed) => parseInt(createHash('sha1').update(seed).digest('hex').slice(0, 8), 16);
const pick = (list, seed) => list[num(seed) % list.length];

export function sampleBatch({ source, role, offset, limit: asked }) {
  const limit = Math.min(asked, 10); // samples come in tens
  const musts = String(role.must_haves || '').split(/[,\n;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const min = role.experience_min ?? 2;
  const max = Math.max(min, role.experience_max ?? min + 4);
  return Array.from({ length: limit }, (_, k) => {
    const i = offset + k;
    const seed = `${role.id}|${source}|${i}`;
    const company = pick(COMPANIES, `${seed}|c`);
    const years = min + (num(`${seed}|y`) % (max - min + 1));
    const skills = [...new Set([...musts.filter((_, j) => num(`${seed}|s${j}`) % 3 !== 0), pick(EXTRA_SKILLS, `${seed}|e1`), pick(EXTRA_SKILLS, `${seed}|e2`)])].slice(0, 6);
    return {
      externalId: `sample-${source}-${i}`,
      fullName: `${pick(FIRST, `${seed}|f`)} ${pick(LAST, `${seed}|l`)}`,
      headline: `${role.title} at ${company}`,
      location: pick(CITIES, `${seed}|loc`),
      experienceYears: years,
      skills,
      summary: `${years} years of experience${skills.length ? ` with ${skills.slice(0, 3).join(', ')}` : ''}. Currently at ${company}.`,
      profileText: `Headline: ${role.title} at ${company}\nYears of experience: ${years}\nSkills: ${skills.join(', ')}\nAbout: ${years} years of experience${skills.length ? ` with ${skills.slice(0, 3).join(', ')}` : ''}.`,
      profileUrl: null,
      isSample: true,
    };
  });
}
