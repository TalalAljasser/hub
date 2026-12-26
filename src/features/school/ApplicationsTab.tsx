import { Award, Briefcase, ChevronDown, ExternalLink, FileText, GraduationCap, Link2, Plus, Send, Trash2, X, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Empty, Field, IconButton, PageHeader, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { LANG, formatNumber, msg, t } from '../../i18n'
import { toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { TabSkeleton } from '../help/Loading'
import {
  KINDS,
  KIND_LABELS,
  STATUS_LABELS,
  STATUS_ORDER,
  applicationsSummary,
  cleanLink,
  deadlineInfo,
  decisionText,
  groupByStatus,
  isClosed,
  linkLabel,
  type Application,
  type ApplicationDraft,
  type ApplicationKind,
  type ApplicationStatus,
} from './applications'
import { removeApplication, saveApplication, useApplications } from './applicationsStore'
import { URGENCY_CHIP } from './format'

const KIND_ICON: Record<ApplicationKind, LucideIcon> = {
  university: GraduationCap,
  job: Briefcase,
  scholarship: Award,
  other: FileText,
}

const KIND_TONE: Record<ApplicationKind, string> = {
  university: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  job: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
  scholarship: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  other: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
}

const STATUS_CHIP: Record<ApplicationStatus, string> = {
  planning: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  applied: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  interview: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  conditional: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  offer: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  accepted: 'bg-emerald-600 text-white dark:bg-emerald-500',
  declined: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  rejected: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
}

/** What each kind's fields are called, and examples. */
const WORDS: Record<ApplicationKind, { name: string; namePh: string; programme: string; programmePh: string; viaPh: string }> = {
  university: {
    name: msg('University or college'),
    namePh: msg('University name'),
    programme: msg('Course'),
    programmePh: msg('e.g. BSc Computer Science'),
    viaPh: msg('e.g. UCAS or Common App'),
  },
  job: { name: msg('Company or organisation'), namePh: msg('Company name'), programme: msg('Role'), programmePh: msg('e.g. Summer intern, Analyst'), viaPh: msg('e.g. a careers site') },
  scholarship: {
    name: msg('Scholarship or funder'),
    namePh: msg('Scholarship name'),
    programme: msg('What it’s for'),
    programmePh: msg('e.g. Master’s tuition'),
    viaPh: msg('e.g. the funder’s website'),
  },
  other: { name: msg('Name'), namePh: msg('What you’re applying for'), programme: msg('Details'), programmePh: msg('Optional'), viaPh: msg('Optional') },
}

/** A university's "Course" is the degree applied for, which Arabic calls something else than a course you take (مادة). */
function programmeLabel(kind: ApplicationKind): string {
  return kind === 'university' && LANG === 'ar' ? t('Course (degree)') : t((WORDS[kind] ?? WORDS.other).programme)
}

type Filter = ApplicationKind | 'all'

/** School → Applications: everything you've applied for (or will), grouped by where it's up to. */
export function ApplicationsTab({ now }: { now: Date }) {
  const apps = useApplications()
  const today = toKey(now)
  const [editing, setEditing] = useState<Application | { kind: ApplicationKind } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [showClosed, setShowClosed] = useState(false)

  const kindsHere = useMemo(() => KINDS.filter((k) => apps?.some((a) => a.kind === k)), [apps])
  // The chips go when one kind is left, so a filter on a kind that's gone falls back to All.
  const active: Filter = filter !== 'all' && kindsHere.includes(filter) ? filter : 'all'
  const shown = useMemo(() => (apps ?? []).filter((a) => active === 'all' || a.kind === active), [apps, active])
  const groups = useMemo(() => groupByStatus(shown), [shown])

  if (!apps) return <TabSkeleton />
  const open = groups.filter((g) => !isClosed(g.status))
  const closed = groups.filter((g) => isClosed(g.status))
  const closedCount = closed.reduce((n, g) => n + g.items.length, 0)
  const add = (kind: ApplicationKind = active === 'all' ? 'university' : active) => {
    haptic()
    setEditing({ kind })
  }

  return (
    <div>
      <PageHeader
        subtitle={applicationsSummary(apps, today)}
        action={
          <Button variant="primary" size="sm" className="shrink-0" onClick={() => add()}>
            <Plus size={15} /> {t('Add')}
          </Button>
        }
      />

      {apps.length === 0 ? (
        <div className="card">
          <Empty icon={<Send size={40} />} title={t('No applications yet')}>
            {t('Keep track of university, job and scholarship applications: deadlines, where each one is up to, and what you hear back. {app} reminds you before each deadline.', { app: APP_NAME })}
          </Empty>
          <div className="-mt-4 flex flex-wrap justify-center gap-2 px-4 pb-6">
            {KINDS.filter((k) => k !== 'other').map((k) => {
              const Icon = KIND_ICON[k]
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => add(k)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:border-slate-300 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Icon size={14} /> {t(KIND_LABELS[k])}
                </button>
              )
            })}
          </div>
        </div>
      ) : (
        <>
          {kindsHere.length > 1 && (
            <div className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label={t('Show')}>
              {(['all', ...kindsHere] as Filter[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={active === k}
                  onClick={() => {
                    haptic()
                    setFilter(k)
                  }}
                  className={cx(
                    'shrink-0 rounded-full px-3 py-1 text-sm font-medium transition active:scale-95',
                    active === k ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                  )}
                >
                  {k === 'all' ? t('All') : t(KIND_LABELS[k])}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-5">
            {open.map((g) => (
              <section key={g.status} aria-label={t(STATUS_LABELS[g.status])}>
                <h3 className="mb-1.5 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                  {t(STATUS_LABELS[g.status])} · {formatNumber(g.items.length)}
                </h3>
                <ul className="space-y-2">
                  {g.items.map((a) => (
                    <ApplicationRow key={a.id} app={a} today={today} onOpen={() => setEditing(a)} />
                  ))}
                </ul>
              </section>
            ))}
            {open.length === 0 && closedCount === 0 && <p className="py-6 text-center text-sm text-slate-400">{t('Nothing here.')}</p>}
          </div>

          {closedCount > 0 && (
            <div className="mt-5">
              <button
                type="button"
                onClick={() => setShowClosed((v) => !v)}
                aria-expanded={showClosed}
                className="flex items-center gap-1 px-1 py-1 text-xs font-semibold tracking-wide text-slate-400 uppercase hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
              >
                <ChevronDown size={14} className={cx('transition', !showClosed && '-rotate-90 rtl:rotate-90')} />
                {t('Closed ({count})', { count: closedCount })}
              </button>
              {showClosed && (
                <ul className="mt-1 space-y-2 opacity-75">
                  {closed.flatMap((g) => g.items).map((a) => (
                    <ApplicationRow key={a.id} app={a} today={today} onOpen={() => setEditing(a)} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}

      {editing && <ApplicationSheet key={'id' in editing ? editing.id : 'new'} app={'id' in editing ? editing : null} kind={editing.kind} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ApplicationRow({ app: a, today, onOpen }: { app: Application; today: string; onOpen: () => void }) {
  const Icon = KIND_ICON[a.kind] ?? FileText
  const due = deadlineInfo(a, today)
  const decision = decisionText(a, today)
  const sub = [a.programme, a.via].filter(Boolean).join(' · ')
  // A row from another device or an import may have no list at all.
  const links = a.links?.length ?? 0
  return (
    <li className="card overflow-hidden">
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 p-3 text-start transition hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', KIND_TONE[a.kind] ?? KIND_TONE.other)}>
          <Icon size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-2">
            <span className="min-w-0 truncate font-semibold">{a.name}</span>
            <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', STATUS_CHIP[a.status])}>{t(STATUS_LABELS[a.status])}</span>
          </span>
          {sub && <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">{sub}</span>}
          {(due || decision || links > 0) && (
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              {due && <span className={cx('rounded-full px-2 py-0.5 font-semibold whitespace-nowrap', URGENCY_CHIP[due.urgency])}>{due.text}</span>}
              {decision && <span className="text-slate-500 dark:text-slate-400">{decision}</span>}
              {links > 0 && (
                <span className="inline-flex items-center gap-0.5 text-slate-400 dark:text-slate-500">
                  <Link2 size={12} /> {formatNumber(links)}
                </span>
              )}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

function ApplicationSheet({ app, kind, onClose }: { app: Application | null; kind: ApplicationKind; onClose: () => void }) {
  const [d, setD] = useState<ApplicationDraft>(() =>
    app
      ? { name: app.name, kind: app.kind, programme: app.programme, via: app.via, deadline: app.deadline, status: app.status, decisionDate: app.decisionDate, notes: app.notes, links: app.links ?? [] }
      : { name: '', kind, status: 'planning', links: [] },
  )
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState('')
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof ApplicationDraft>(k: K, v: ApplicationDraft[K]) => setD((x) => ({ ...x, [k]: v }))
  const words = WORDS[d.kind] ?? WORDS.other
  const ok = d.name.trim().length > 0

  function addLink() {
    if (!link.trim()) return
    const href = cleanLink(link)
    if (!href) return setLinkError(t('That doesn’t look like a web address.'))
    setD((x) => ({ ...x, links: x.links.includes(href) ? x.links : [...x.links, href] }))
    setLink('')
    setLinkError('')
  }

  async function save() {
    if (!ok || saving) return
    // A link typed but not added yet still counts.
    const href = link.trim() ? cleanLink(link) : null
    if (link.trim() && !href) return setLinkError(t('That doesn’t look like a web address.'))
    setSaving(true)
    try {
      await saveApplication(app?.id ?? null, href ? { ...d, links: [...d.links, href] } : d)
      haptic('success')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={app ? t('Edit application') : t('New application')}
      footer={
        <>
          {app ? (
            <Button
              variant="danger"
              onClick={() => {
                void removeApplication(app)
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!ok || saving}>
            {app ? t('Save') : t('Add application')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div role="radiogroup" aria-label={t('Type')} className="grid grid-cols-4 gap-1.5">
          {KINDS.map((k) => {
            const Icon = KIND_ICON[k]
            const on = d.kind === k
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set('kind', k)}
                className={cx(
                  'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-xs font-medium transition active:scale-95',
                  on ? 'border-accent-500 bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300',
                )}
              >
                <Icon size={18} />
                <span className="max-w-full truncate">{t(KIND_LABELS[k])}</span>
              </button>
            )
          })}
        </div>
        <Field label={t(words.name)}>
          <input className="field" value={d.name} autoFocus={!app} onChange={(e) => set('name', e.target.value)} placeholder={t(words.namePh)} />
        </Field>
        <Field label={programmeLabel(d.kind)}>
          <input className="field" value={d.programme ?? ''} onChange={(e) => set('programme', e.target.value)} placeholder={t(words.programmePh)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Status')}>
            <select className="field" value={d.status} onChange={(e) => set('status', e.target.value as ApplicationStatus)}>
              {STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {t(STATUS_LABELS[s])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Deadline')}>
            <input type="date" className="field" value={d.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || undefined)} />
          </Field>
        </div>
        <Field label={t('Decision date')} hint={t('When you expect to hear back, or did.')}>
          <input type="date" className="field" value={d.decisionDate ?? ''} onChange={(e) => set('decisionDate', e.target.value || undefined)} />
        </Field>
        <Field label={t('Applied through')}>
          <input className="field" value={d.via ?? ''} onChange={(e) => set('via', e.target.value)} placeholder={t(words.viaPh)} />
        </Field>

        <div>
          <p className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Links')}</p>
          {d.links.length > 0 && (
            <ul className="mb-2 space-y-1">
              {d.links.map((href) => (
                <li key={href} className="flex items-center gap-2 rounded-lg bg-slate-50 py-1 ps-2.5 pe-1 text-sm dark:bg-slate-800/60">
                  <a href={href} target="_blank" rel="noreferrer noopener" className="flex min-w-0 flex-1 items-center gap-1.5 text-accent-700 dark:text-accent-300">
                    <ExternalLink size={13} className="shrink-0" />
                    <span className="truncate">{linkLabel(href)}</span>
                  </a>
                  <IconButton label={t('Remove {link}', { link: linkLabel(href) })} className="h-7 w-7 shrink-0" onClick={() => set('links', d.links.filter((l) => l !== href))}>
                    <X size={14} />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input
              className="field"
              type="url"
              inputMode="url"
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                setLinkError('')
              }}
              onKeyDown={(e) => {
                // Enter adds the link rather than saving the whole form.
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addLink()
                }
              }}
              placeholder={t('Portal, course page or job advert')}
              aria-label={t('Add a link')}
            />
            <Button onClick={() => addLink()} disabled={!link.trim()}>
              <Plus size={15} /> {t('Add')}
            </Button>
          </div>
          {linkError && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{linkError}</p>}
        </div>

        <Field label={t('Notes')}>
          <textarea className="field min-h-20" value={d.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder={t('Requirements, references, what to send…')} />
        </Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
