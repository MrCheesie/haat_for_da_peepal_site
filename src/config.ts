/**
 * Shared site details. Phone numbers come from PUBLIC_CONTACT_NUMBERS
 * (Vercel environment variable, comma separated). If none are set the
 * payment notice falls back to the emails below.
 */
const numbers = (import.meta.env.PUBLIC_CONTACT_NUMBERS ?? '')
  .split(',')
  .map((value: string) => value.trim())
  .filter(Boolean);

export const CONTACT_NUMBERS: string[] = numbers;

export const CONTACT_EMAILS = ['alrisdotbot@gmail.com', 'alrisdhanwani@gmail.com'];

export const WHEN_WHERE = {
  date: '24 December',
  time: '2:00 pm onwards',
  place: 'MGIS grounds',
};

/** One-line version, used in the footer and hero. */
export const WHEN_WHERE_LINE = `${WHEN_WHERE.date}, ${WHEN_WHERE.time} · ${WHEN_WHERE.place}`;

export const SITE = {
  name: 'Haat of the Peepal',
  fair: 'MGIS',
  tagline: 'A student-run haat under the peepal tree, raising money to redesign a space at school.',
};
