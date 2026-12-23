/**
 * Shared site details.
 */

/** The only number shown on the site, including the warning banner. */
export const CONTACT_NUMBERS = ['+91 8758533647'];

export const CONTACT_NUMBERS_LABEL = 'Siddhant Chawla, Grade 9 Initiator';

export const CONTACT_EMAILS = ['alrisdotbot@gmail.com', 'alrisdhanwani@gmail.com'];

/**
 * Big tables are gone. Flip this back to `false` if more become available: the
 * size picker disables "Big table", marks it sold out, and shows the note below.
 */
export const LARGE_TABLES_SOLD_OUT = true;

export const LARGE_SOLD_OUT_NOTE =
  'If you need a big table, you can book 2 small tables or 2 medium tables next to each other.';

/**
 * Table registrations are closed for this year's fair. Flip this back to
 * `false` to reopen the booking flow (the API also rejects bookings while true).
 */
export const REGISTRATIONS_CLOSED = true;

export const WHEN_WHERE = {
  date: '24 December',
  time: '3:00 pm onwards',
  place: 'MGIS grounds',
};

/** One-line version, used in the footer and hero. */
export const WHEN_WHERE_LINE = `${WHEN_WHERE.date}, ${WHEN_WHERE.time} · ${WHEN_WHERE.place}`;

export const SITE = {
  name: 'Haat of the Peepal',
  fair: 'MGIS',
  tagline: 'A student-run haat under the peepal tree, raising money to redesign a space at school.',
};
