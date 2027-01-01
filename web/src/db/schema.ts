import {
  bigint,
  bigserial,
  char,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'
import type { SieveStep, TwApplyRequirement, TwStarDetail, TwTechDetail, TwTechRequirement, UacSubject, UsSatRequirement } from './types'

// Read-only mirror of supabase/migrations/0001-0005. schema.test.ts checks every
// column here exists in the database.

const provenance = {
  sourceId: integer('source_id').notNull(),
  sourceUrl: text('source_url').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull(),
}

const num = (name: string) => numeric(name, { mode: 'number' })

export const source = pgTable('source', {
  id: serial('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  license: text('license'),
})

export const institution = pgTable('institution', {
  id: serial('id').primaryKey(),
  countryCode: char('country_code', { length: 2 }).notNull(),
  nameEn: text('name_en').notNull(),
  nameZh: text('name_zh'),
  domain: text('domain').notNull(),
  webUrl: text('web_url'),
  openalexId: text('openalex_id'),
  rorId: text('ror_id'),
  control: text('control', { enum: ['public', 'private'] }),
  ...provenance,
  scorecardId: integer('scorecard_id'),
  city: text('city'),
  region: text('region'),
  openalexCheckedAt: timestamp('openalex_checked_at', { withTimezone: true, mode: 'date' }),
  // Where a Taiwanese school's city comes from (US cities come with the row itself).
  placeSourceId: integer('place_source_id'),
  placeSourceUrl: text('place_source_url'),
  placeFetchedAt: timestamp('place_fetched_at', { withTimezone: true, mode: 'date' }),
})

export const field = pgTable('field', {
  code: text('code').primaryKey(),
  nameZh: text('name_zh').notNull(),
  nameEn: text('name_en').notNull(),
  sort: integer('sort').notNull(),
})

export const program = pgTable('program', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  nameZh: text('name_zh'),
  nameEn: text('name_en'),
  fieldCode: text('field_code'),
  level: text('level').notNull(),
  ...provenance,
  code: text('code'),
})

export const admissionStat = pgTable('admission_stat', {
  id: serial('id').primaryKey(),
  programId: integer('program_id').notNull(),
  year: integer('year').notNull(),
  pathway: text('pathway').notNull(),
  minScore: num('min_score'),
  admittedCount: integer('admitted_count'),
  subjects: jsonb('subjects').$type<UacSubject[]>().notNull(),
  tiebreak: text('tiebreak'),
  ...provenance,
  admissionRate: num('admission_rate'),
  sieve: jsonb('sieve').$type<SieveStep[] | null>(),
  detail: jsonb('detail').$type<TwStarDetail | TwTechDetail | null>(),
})

export const admissionRequirement = pgTable('admission_requirement', {
  id: serial('id').primaryKey(),
  programId: integer('program_id').notNull(),
  year: integer('year').notNull(),
  pathway: text('pathway').notNull(),
  systemCode: text('system_code').notNull(),
  requirement: jsonb('requirement').$type<TwApplyRequirement | TwTechRequirement | UsSatRequirement>().notNull(),
  ...provenance,
})

export const cost = pgTable('cost', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  year: integer('year').notNull(),
  residency: text('residency', { enum: ['local', 'out_of_state', 'international'] }).notNull(),
  tuition: num('tuition').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  ...provenance,
})

/** Taiwan: fees per semester and kind of college. */
export const tuitionStandard = pgTable('tuition_standard', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  year: integer('year').notNull(),
  college: text('college').notNull(),
  amount: integer('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  ...provenance,
})

export const strength = pgTable('strength', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  topicId: text('topic_id').notNull(),
  topicName: text('topic_name').notNull(),
  fieldName: text('field_name').notNull(),
  worksCount: integer('works_count').notNull(),
  citedByCount: integer('cited_by_count').notNull(),
  rank: integer('rank').notNull(),
  ...provenance,
})

export const institutionStat = pgTable('institution_stat', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  year: integer('year').notNull(),
  studentSize: integer('student_size'),
  completionRate: num('completion_rate'),
  medianEarnings: num('median_earnings'),
  currency: char('currency', { length: 3 }),
  ...provenance,
})

// Website-written tables (migration 0007), accessed through the write connection.

export const rateLimitEvent = pgTable('rate_limit_event', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  purpose: text('purpose').notNull(),
  key: char('key', { length: 64 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
})

export const visitDay = pgTable(
  'visit_day',
  {
    day: date('day', { mode: 'string' }).notNull(),
    visitor: char('visitor', { length: 64 }).notNull(),
    pageType: text('page_type').notNull(),
    views: integer('views').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.visitor, t.pageType] })],
)

export const visitMonth = pgTable(
  'visit_month',
  {
    month: char('month', { length: 7 }).notNull(),
    visitor: char('visitor', { length: 64 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.month, t.visitor] })],
)

export const visitorSeen = pgTable('visitor_seen', {
  visitor: char('visitor', { length: 64 }).primaryKey(),
  firstDay: date('first_day', { mode: 'string' }).notNull(),
  country: char('country', { length: 2 }),
})

export const usageDaily = pgTable(
  'usage_daily',
  {
    day: date('day', { mode: 'string' }).notNull(),
    pageType: text('page_type').notNull(),
    visitors: integer('visitors').notNull(),
    views: integer('views').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.pageType] })],
)

export const usageMonthly = pgTable('usage_monthly', {
  month: char('month', { length: 7 }).primaryKey(),
  visitors: integer('visitors').notNull(),
})

// Guards around the counters and the admin login (migration 0018), same write connection.

export const visitRefusedDaily = pgTable(
  'visit_refused_daily',
  {
    day: date('day', { mode: 'string' }).notNull(),
    reason: text('reason').notNull(),
    count: integer('count').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.reason] })],
)

export const visitNetworkDay = pgTable(
  'visit_network_day',
  {
    day: date('day', { mode: 'string' }).notNull(),
    network: char('network', { length: 64 }).notNull(),
    views: integer('views').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.network] })],
)

export const usageRollupRun = pgTable('usage_rollup_run', {
  day: date('day', { mode: 'string' }).primaryKey(),
  ranAt: timestamp('ran_at', { withTimezone: true, mode: 'date' }).notNull(),
})

export const adminLoginFailure = pgTable('admin_login_failure', {
  minute: timestamp('minute', { withTimezone: true, mode: 'date' }).primaryKey(),
  count: integer('count').notNull(),
})

export const adminSessionRevoked = pgTable('admin_session_revoked', {
  tokenHash: char('token_hash', { length: 64 }).primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
})

// Case submissions (migration 0008). case_submission and the two small tables are
// written through the write connection; public pages read only case_public.

export const caseSubmission = pgTable('case_submission', {
  id: serial('id').primaryKey(),
  institutionId: integer('institution_id').notNull(),
  programId: integer('program_id'),
  majorText: text('major_text'),
  applyYear: integer('apply_year').notNull(),
  channel: text('channel').notNull(),
  result: text('result').notNull(),
  scores: jsonb('scores').$type<Record<string, unknown>>().notNull().default({}),
  projectsText: text('projects_text'),
  experiencesText: text('experiences_text'),
  story: text('story'),
  status: text('status').notNull().default('pending'),
  manageTokenHash: char('manage_token_hash', { length: 64 }).notNull(),
  contentHash: char('content_hash', { length: 64 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  statusChangedAt: timestamp('status_changed_at', { withTimezone: true, mode: 'date' }),
})

// Mirror of the case_public view (published rows, no hashes, no status). Declared
// as a table only so columns can be typed; it is never created from here.
export const casePublic = pgTable('case_public', {
  id: integer('id').notNull(),
  institutionId: integer('institution_id').notNull(),
  programId: integer('program_id'),
  majorText: text('major_text'),
  applyYear: integer('apply_year').notNull(),
  channel: text('channel').notNull(),
  result: text('result').notNull(),
  scores: jsonb('scores').$type<Record<string, unknown>>().notNull(),
  projectsText: text('projects_text'),
  experiencesText: text('experiences_text'),
  story: text('story'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull(),
})

// What visitors send through /{locale}/report (migration 0017). Write connection only.
export const errorReport = pgTable('error_report', {
  id: serial('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  locale: text('locale').notNull(),
  pagePath: text('page_path'),
  kind: text('kind').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'),
})

export const submissionRejectionDaily = pgTable(
  'submission_rejection_daily',
  {
    day: date('day', { mode: 'string' }).notNull(),
    reason: text('reason').notNull(),
    count: integer('count').notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.reason] })],
)

export const siteCounter = pgTable('site_counter', {
  key: text('key').primaryKey(),
  value: bigint('value', { mode: 'number' }).notNull(),
})
