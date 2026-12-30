// Limits that keep the statistics hard to inflate. A visit over a limit is not counted at
// all; it is added to visit_refused_daily instead, so a strange day can be explained. The
// admin pages, the export and docs/deploy.md state these numbers.

// New visitor codes one network can create per Taipei day.
export const MAX_NEW_PER_SOURCE = 30

// Views one visitor code can add per page type per Taipei day.
export const MAX_VIEWS = 40

// Views one network can add per Taipei day, over all its visitor codes. A class of 30
// students behind one school address would each have to open 50 pages in one day to reach
// it; a lesson spent on the site is closer to 10–20 pages each (300–600). Without this
// ceiling the two limits above still allow 30 codes × 40 views × 11 page types = 13,200.
export const MAX_NETWORK_VIEWS = 1500

// Before the limits above, a visitor code could add 500 views per page type per day, there
// was no network ceiling, and refused visits were not recorded. Stated in the export.
export const OLD_MAX_VIEWS = 500
