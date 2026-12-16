/** Role level worked out from the minimum years of experience, so the writer and profile finder keep their level bands. */
export const levelFromYears = (min) => (min <= 1 ? 'Junior' : min <= 4 ? 'Mid' : min <= 8 ? 'Senior' : 'Lead');

/** "3-6 years", "3+ years" or "Fresher" for display and prompts. */
export function experienceText(min, max) {
  if (min == null) return '';
  if (max == null) return `${min}+ years`;
  if (max === 0) return 'Fresher';
  return min === max ? `${min} years` : `${min}-${max} years`;
}
