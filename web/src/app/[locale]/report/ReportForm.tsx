'use client'

import { startTransition, useActionState, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Locale } from '@/i18n/config'
import type { Dictionary } from '@/i18n/dictionaries'
import { REPORT_KINDS, REPORT_MAX } from '@/lib/cases/types'
import { useReady } from '@/lib/use-ready'
import { submitReportAction, type ReportFormState } from './actions'

type Props = {
  locale: Locale
  path: string | null
  t: Dictionary['report']
  /** Texts by error code: the case form's reasons plus the report form's own. */
  errors: Record<string, string>
  /** "{n}/{max} characters" */
  count: string
}

const field = 'w-full rounded-lg border border-line bg-surface px-2 py-1.5'

/**
 * Next keeps a page it navigates away from in a hidden <Activity>. After a report was sent the
 * form is remounted as soon as it is hidden, so coming back shows an empty form.
 */
export default function ReportForm(props: Props) {
  const [generation, setGeneration] = useState(0)
  const sent = useRef(false)
  useLayoutEffect(
    () => () => {
      if (sent.current) {
        sent.current = false
        setGeneration((g) => g + 1)
      }
    },
    [],
  )
  return (
    <Body
      key={generation}
      {...props}
      onDone={() => {
        sent.current = true
      }}
    />
  )
}

function Body({ locale, path, t, errors: texts, count, onDone }: Props & { onDone: () => void }) {
  const [state, dispatch, pending] = useActionState<ReportFormState, FormData>(submitReportAction, { status: 'idle' })
  const ready = useReady()
  const [kind, setKind] = useState('')
  const [message, setMessage] = useState('')
  const startedAt = useRef(0)
  useEffect(() => {
    startedAt.current = Date.now()
  }, [])
  useEffect(() => {
    if (state.status === 'done') onDone()
  }, [state.status, onDone])

  if (state.status === 'done') {
    return (
      <div role="status" className="space-y-3">
        <p className="text-lg font-semibold">{t.done.thanks}</p>
        <p>{t.done.next}</p>
        {path && (
          <p>
            <Link href={path} prefetch={false} className="text-brand underline">{t.done.back}</Link>
          </p>
        )}
      </div>
    )
  }

  const errors = state.status === 'error' ? state.errors : []
  const text = (code: string) => texts[code] ?? texts.unknown
  const errorOf = (name: string) =>
    errors.filter((e) => e.field === name).map((e) => text(e.code)).join(' ')
  const kindError = errorOf('kind')
  const messageError = errorOf('message')
  const formError = state.status === 'unavailable' ? t.unavailable : errorOf('form')
  const n = [...message].length

  return (
    <form
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        fd.set('startedAt', String(startedAt.current))
        startTransition(() => dispatch(fd))
      }}
    >
      <fieldset disabled={!ready} className="waits min-w-0 space-y-5">
        {formError && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{formError}</p>
        )}
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="path" value={path ?? ''} />
        {path && (
          <p className="text-sm">
            <span className="block font-medium">{t.page}</span>
            <span className="text-subtle [overflow-wrap:anywhere]">{path}</span>
          </p>
        )}

        <div>
          <label htmlFor="rf-kind" className="block text-sm font-medium">{t.kind}</label>
          <select
            id="rf-kind"
            name="kind"
            required
            className={`${field} sm:max-w-xs`}
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            aria-invalid={kindError !== '' || undefined}
            aria-describedby={kindError ? 'rf-kind-err' : undefined}
          >
            <option value="">{t.kindChoose}</option>
            {REPORT_KINDS.map((k) => (
              <option key={k} value={k}>{t.kinds[k]}</option>
            ))}
          </select>
          {kindError && <p id="rf-kind-err" role="alert" className="mt-1 text-sm text-red-700">{kindError}</p>}
        </div>

        <div>
          <label htmlFor="rf-message" className="block text-sm font-medium">{t.message}</label>
          <textarea
            id="rf-message"
            name="message"
            required
            rows={6}
            className={field}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            aria-invalid={messageError !== '' || undefined}
            aria-describedby={`rf-message-hint rf-message-count${messageError ? ' rf-message-err' : ''}`}
          />
          <p className="flex items-start justify-between gap-4 text-xs text-subtle">
            <span id="rf-message-hint">{kind === 'takedown' ? t.messageHintTakedown : t.messageHint}</span>
            <span id="rf-message-count" className={`shrink-0 tabular-nums ${n > REPORT_MAX ? 'text-red-700' : ''}`}>
              {count.replace('{n}', String(n)).replace('{max}', REPORT_MAX.toLocaleString('en-US'))}
            </span>
          </p>
          {messageError && <p id="rf-message-err" role="alert" className="mt-1 text-sm text-red-700">{messageError}</p>}
        </div>

        {/* Trap for bots: people never see or reach it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="rf-website">Website</label>
          <input id="rf-website" type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>

        <p className="text-sm text-subtle">{t.noReply}</p>
        <button type="submit" disabled={pending} className="btn-primary disabled:opacity-60">
          {pending ? t.submitting : t.submit}
        </button>
      </fieldset>
    </form>
  )
}
