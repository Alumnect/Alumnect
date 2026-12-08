import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { format } from 'date-fns'
import {
  CalendarClock,
  Check,
  Copy,
  Loader2,
  Plus,
  ScanSearch,
  Users,
  Video,
  XCircle,
  Info,
  ShieldAlert,
} from 'lucide-react'
import { Button, ConfirmModal, Modal, toast } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  useCancelMeetSession,
  useCheckMeetAttendance,
  useCreateMeetSession,
  useGoogleMeetStatus,
  useConnectGoogleMeet,
  useTaskMeetSessions,
} from '../hooks/useMentoringTasks'
import { isMeetJoinable, sortMeetSessions } from '../utils/meetSessions'
import type {
  MeetAttendanceMatchMethod,
  MeetAttendanceStatus,
  MeetSessionStatus,
  MentoringDisputeMeetSession,
  MentoringMeetAttendanceResponse,
  MentoringMeetSession,
} from '../model/mentoringTaskTypes'

const errMsg = (err: unknown): string => {
  const e = err as { response?: { data?: { message?: string } }; message?: string }
  return e?.response?.data?.message || e?.message || ''
}

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return ''
  try {
    return format(new Date(iso), 'dd/MM/yyyy HH:mm')
  } catch {
    return iso
  }
}

const STATUS_STYLE: Record<MeetSessionStatus, string> = {
  SCHEDULED: 'bg-info-soft text-info',
  IN_PROGRESS: 'bg-success-soft text-success',
  COMPLETED: 'bg-surface-3 text-text-muted',
  CANCELLED: 'bg-danger-soft text-danger',
}

const ATTENDANCE_STYLE: Record<MeetAttendanceStatus, string> = {
  VERIFIED_PASS: 'bg-success-soft text-success',
  LOW_ATTENDANCE_WARNING: 'bg-warning-soft text-warning',
  NO_SHOW: 'bg-danger-soft text-danger',
  PENDING_CHECK: 'bg-surface-3 text-text-muted',
}

const BAR_STYLE: Record<MeetAttendanceStatus, string> = {
  VERIFIED_PASS: 'bg-success',
  LOW_ATTENDANCE_WARNING: 'bg-warning',
  NO_SHOW: 'bg-danger',
  PENDING_CHECK: 'bg-slate-400',
}

/** Badge trạng thái điểm danh dùng chung (Workspace & Admin) */
export function MeetAttendanceBadge({ status }: { status: MeetAttendanceStatus }) {
  const { t } = useTranslation()
  return (
    <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold', ATTENDANCE_STYLE[status] ?? ATTENDANCE_STYLE.PENDING_CHECK)}>
      {t(`mentoring.meetAttendance_${status}`, status)}
    </span>
  )
}

/** Độ tin cậy theo phương thức đối chiếu: DISPLAY_NAME / ANONYMOUS_FALLBACK chỉ mang tính tham khảo */
export function MeetMatchMethodNote({ method }: { method?: MeetAttendanceMatchMethod | null }) {
  const { t } = useTranslation()
  if (!method || method === 'NONE') return null
  const low = method === 'DISPLAY_NAME' || method === 'ANONYMOUS_FALLBACK'
  return (
    <p className={cn('flex items-start gap-1.5 text-[11.5px]', low ? 'text-warning' : 'text-text-subtle')}>
      {low ? <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
      {t(`mentoring.meetMatch_${method}`)}
    </p>
  )
}

/* ------------------------------- Modal tạo phòng ------------------------------- */

/** Giá trị mặc định cho input datetime-local: đầu giờ kế tiếp theo múi giờ trình duyệt */
function nextHourLocal(): string {
  const d = new Date()
  d.setHours(d.getHours() + 1, 0, 0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function CreateMeetModal({
  isOpen,
  onClose,
  taskId,
  taskTitle,
}: {
  isOpen: boolean
  onClose: () => void
  taskId: number
  taskTitle: string
}) {
  const { t } = useTranslation()
  const create = useCreateMeetSession(taskId)
  const { data: gStatus, isLoading: loadingStatus } = useGoogleMeetStatus(isOpen)
  const connect = useConnectGoogleMeet()
  const [title, setTitle] = useState(() => t('mentoring.meetDefaultTitle', { title: taskTitle }))
  const [start, setStart] = useState(nextHourLocal)
  const [duration, setDuration] = useState('60')
  const [error, setError] = useState<string | null>(null)

  const needConnect = !loadingStatus && gStatus && (!gStatus.configured || !gStatus.connected)

  const submit = () => {
    setError(null)
    const mins = Number(duration)
    const when = new Date(start)
    if (!title.trim()) return setError(t('mentoring.meetTitleRequired'))
    if (!start || Number.isNaN(when.getTime())) return setError(t('mentoring.meetStartRequired'))
    if (!Number.isInteger(mins) || mins < 15 || mins > 480) return setError(t('mentoring.meetDurationInvalid'))
    create.mutate(
      { title: title.trim(), scheduledStartTime: when.toISOString(), scheduledDurationMinutes: mins },
      {
        onSuccess: () => {
          toast.success(t('mentoring.meetCreatedToast'))
          onClose()
        },
        onError: (e) => setError(errMsg(e) || t('mentoring.meetCreateError')),
      },
    )
  }

  const inputCls =
    'w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text outline-none transition focus:border-primary-solid focus:ring-2 focus:ring-primary-solid/20'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('mentoring.meetCreateTitle')}
      icon={<Video className="h-5 w-5" />}
      maxWidthClassName="max-w-lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={create.isPending}>
            {t('common.cancel')}
          </Button>
          {!needConnect && (
            <Button onClick={submit} disabled={create.isPending || loadingStatus} leftIcon={create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}>
              {t('mentoring.meetCreateSubmit')}
            </Button>
          )}
        </div>
      }
    >
      {needConnect ? (
        <div className="space-y-3 rounded-2xl border border-warning-border bg-warning-soft p-4 text-sm">
          <p className="text-text">
            {gStatus && !gStatus.configured ? t('mentoring.meetNotConfigured') : t('mentoring.meetNeedConnect')}
          </p>
          {gStatus?.configured && (
            <Button
              onClick={() => connect.mutate(undefined, { onError: (e) => toast.error(e.message || t('mentoring.meetConnectError')) })}
              disabled={connect.isPending}
              leftIcon={connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
            >
              {t('mentoring.meetConnectBtn')}
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-text-muted">{t('mentoring.meetFieldTitle')}</span>
            <input className={inputCls} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-text-muted">{t('mentoring.meetFieldStart')}</span>
              <input type="datetime-local" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-text-muted">{t('mentoring.meetFieldDuration')}</span>
              <input type="number" min={15} max={480} step={5} className={inputCls} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-text-subtle">{t('mentoring.meetCreateHint')}</p>
          {error && <p className="rounded-xl bg-danger-soft p-2.5 text-xs font-medium text-danger">{error}</p>}
        </div>
      )}
    </Modal>
  )
}

/* ------------------------------- Thẻ buổi họp ------------------------------- */

function MeetSessionCard({
  session,
  taskId,
  result,
  onResult,
}: {
  session: MentoringMeetSession
  taskId: number
  result?: MentoringMeetAttendanceResponse
  onResult: (id: number, r: MentoringMeetAttendanceResponse) => void
}) {
  const { t } = useTranslation()
  const cancel = useCancelMeetSession(taskId)
  const check = useCheckMeetAttendance(taskId)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [copied, setCopied] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)

  const joinable = isMeetJoinable(session)
  const hasAttendance = session.attendanceStatus !== 'PENDING_CHECK' || !!session.checkedAt
  const ratio = Math.max(0, Math.min(100, session.attendanceRatio ?? 0))

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(session.meetingUri)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error(t('mentoring.meetCopyFailed'))
    }
  }

  const runCheck = () => {
    setCheckError(null)
    check.mutate(
      { sessionId: session.id },
      {
        onSuccess: (r) => onResult(session.id, r),
        onError: (e) => setCheckError(errMsg(e) || t('mentoring.meetCheckError')),
      },
    )
  }

  const doCancel = () =>
    cancel.mutate(session.id, {
      onSuccess: () => {
        setConfirmCancel(false)
        toast.success(t('mentoring.meetCancelledToast'))
      },
      onError: (e) => {
        setConfirmCancel(false)
        toast.error(errMsg(e) || t('mentoring.meetCancelError'))
      },
    })

  return (
    <article className={cn('rounded-2xl border bg-surface p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)]', joinable ? 'border-primary-soft-border' : 'border-border')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="break-words text-sm font-bold text-text">{session.title}</h4>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5" />
              {fmtDateTime(session.scheduledStartTime)}
            </span>
            <span>{t('mentoring.meetDurationMin', { count: session.scheduledDurationMinutes })}</span>
            {session.meetingCode && (
              <span className="font-mono text-text-subtle">{t('mentoring.meetCode')}: {session.meetingCode}</span>
            )}
          </p>
        </div>
        <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold', STATUS_STYLE[session.status] ?? STATUS_STYLE.COMPLETED)}>
          {t(`mentoring.meetStatus_${session.status}`, session.status)}
        </span>
      </div>

      {joinable && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={session.meetingUri}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary-solid px-4 text-sm font-bold text-on-primary shadow-sm transition hover:bg-primary-hover"
          >
            <Video className="h-4 w-4" />
            {t('mentoring.meetJoin')}
          </a>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-text-muted transition hover:bg-surface-2 hover:text-text"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t('mentoring.meetCopied') : t('mentoring.meetCopyLink')}
          </button>
          {session.canCancel && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-danger transition hover:bg-danger-soft"
            >
              <XCircle className="h-3.5 w-3.5" />
              {t('mentoring.meetCancelBtn')}
            </button>
          )}
        </div>
      )}

      {/* Kết quả đối soát điểm danh */}
      {hasAttendance && session.status !== 'CANCELLED' && (
        <div className="mt-3 space-y-2 rounded-xl bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-text-subtle">{t('mentoring.meetAttendanceTitle')}</span>
            <MeetAttendanceBadge status={session.attendanceStatus} />
          </div>
          {session.attendanceRatio != null && (
            <div className="h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={Math.round(ratio)} aria-valuemin={0} aria-valuemax={100}>
              <div className={cn('h-full rounded-full transition-all', BAR_STYLE[session.attendanceStatus])} style={{ width: `${Math.round(ratio)}%` }} />
            </div>
          )}
          <p className="text-xs text-text">
            {t('mentoring.meetAttendanceSummary', {
              mentee: session.menteeAttendedMinutes ?? 0,
              mentor: session.mentorAttendedMinutes ?? 0,
              total: session.scheduledDurationMinutes,
            })}
            {session.attendanceRatio != null && <b className="ml-1 tabular-nums"> ({Math.round(ratio)}%)</b>}
          </p>
          {session.attendanceWarningNote && (
            <p className="flex items-start gap-1.5 text-xs text-warning">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {session.attendanceWarningNote}
            </p>
          )}
          <MeetMatchMethodNote method={session.attendanceMatchMethod} />
          {session.checkedAt && <p className="text-[11px] text-text-subtle">{t('mentoring.meetCheckedAt', { time: fmtDateTime(session.checkedAt) })}</p>}
        </div>
      )}

      {session.canCheckAttendance && (
        <div className="mt-3">
          <Button
            size="sm"
            variant="outline"
            onClick={runCheck}
            disabled={check.isPending}
            leftIcon={check.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
            className="h-9 rounded-xl text-xs"
          >
            {check.isPending ? t('mentoring.meetChecking') : t('mentoring.meetCheckBtn')}
          </Button>
          {checkError && <p className="mt-2 rounded-xl bg-danger-soft p-2.5 text-xs font-medium text-danger">{checkError}</p>}
        </div>
      )}

      {result && (
        <div className="mt-3 space-y-2 rounded-xl border border-border p-3">
          {result.message && <p className="text-xs text-text-muted">{result.message}</p>}
          {result.participants?.length > 0 && (
            <ul className="divide-y divide-border">
              {result.participants.map((p, i) => (
                <li key={`${p.displayName}-${i}`} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 shrink-0 text-text-subtle" />
                    <span className="truncate font-semibold text-text">{p.displayName}</span>
                    <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold text-text-muted">
                      {t(`mentoring.meetRole_${p.role}`, p.role)}
                    </span>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-text">{t('mentoring.meetMinutes', { count: p.minutes })}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={doCancel}
        isLoading={cancel.isPending}
        title={t('mentoring.meetCancelConfirmTitle')}
        message={t('mentoring.meetCancelConfirmDesc', { title: session.title })}
        confirmText={t('mentoring.meetCancelBtn')}
        variant="danger"
      />
    </article>
  )
}

/* ------------------------------- Tab Buổi họp ------------------------------- */

interface MeetTabProps {
  taskId: number
  taskTitle: string
  /** Mentor của task, task chưa đóng */
  canCreate: boolean
  workingMode?: string | null
}

export function MentoringMeetTab({ taskId, taskTitle, canCreate, workingMode }: MeetTabProps) {
  const { t } = useTranslation()
  const { data, isLoading, isError, error } = useTaskMeetSessions(taskId)
  const [createOpen, setCreateOpen] = useState(false)
  const [results, setResults] = useState<Record<number, MentoringMeetAttendanceResponse>>({})
  const sessions = useMemo(() => sortMeetSessions(data ?? []), [data])
  const offline = workingMode === 'OFFLINE'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-text-subtle">{t('mentoring.meetListTitle')}</h4>
        {canCreate && !offline && (
          <Button size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" />} className="h-9 rounded-xl text-xs">
            {t('mentoring.meetCreateBtn')}
          </Button>
        )}
      </div>

      {canCreate && offline && (
        <p className="flex items-start gap-2 rounded-2xl bg-surface-2 p-3 text-xs text-text-muted">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          {t('mentoring.meetOfflineNote')}
        </p>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl bg-surface-2 p-4 text-sm text-text-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('common.loading')}
        </div>
      ) : isError ? (
        <p className="rounded-2xl bg-surface-2 p-4 text-sm text-text-muted">{error?.message || t('mentoring.meetLoadError')}</p>
      ) : sessions.length === 0 ? (
        <div className="rounded-2xl bg-surface-2 p-6 text-center">
          <Video className="mx-auto mb-2 h-6 w-6 text-text-subtle" />
          <p className="text-sm font-semibold text-text">{t('mentoring.meetEmptyTitle')}</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-text-subtle">
            {canCreate && !offline ? t('mentoring.meetEmptyMentor') : t('mentoring.meetEmptyStudent')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => (
            <MeetSessionCard
              key={s.id}
              session={s}
              taskId={taskId}
              result={results[s.id]}
              onResult={(id, r) => setResults((prev) => ({ ...prev, [id]: r }))}
            />
          ))}
        </div>
      )}

      {createOpen && <CreateMeetModal isOpen onClose={() => setCreateOpen(false)} taskId={taskId} taskTitle={taskTitle} />}
    </div>
  )
}

/** Thẻ nhỏ "Buổi họp sắp tới" ở tab Tổng quan */
export function MentoringMeetUpcoming({
  taskId,
  taskTitle,
  canCreate,
  workingMode,
  onOpenTab,
}: MeetTabProps & { onOpenTab: () => void }) {
  const { t } = useTranslation()
  const { data } = useTaskMeetSessions(taskId)
  const [createOpen, setCreateOpen] = useState(false)
  const next = useMemo(() => sortMeetSessions(data ?? []).find(isMeetJoinable), [data])
  const offline = workingMode === 'OFFLINE'

  return (
    <>
      {next ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-text">{next.title}</p>
          <p className="text-xs text-text-muted">
            {fmtDateTime(next.scheduledStartTime)} · {t('mentoring.meetDurationMin', { count: next.scheduledDurationMinutes })}
          </p>
          <a
            href={next.meetingUri}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-primary-solid px-3.5 text-xs font-bold text-on-primary transition hover:bg-primary-hover"
          >
            <Video className="h-3.5 w-3.5" />
            {t('mentoring.meetJoin')}
          </a>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-text-subtle">{t('mentoring.meetNoUpcoming')}</p>
          {canCreate && !offline && (
            <Button size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" />} className="h-9 rounded-xl text-xs">
              {t('mentoring.meetCreateBtn')}
            </Button>
          )}
        </div>
      )}
      <button type="button" onClick={onOpenTab} className="mt-3 block text-xs font-semibold text-primary-solid hover:underline">
        {t('mentoring.workspaceViewAll')}
      </button>
      {createOpen && <CreateMeetModal isOpen onClose={() => setCreateOpen(false)} taskId={taskId} taskTitle={taskTitle} />}
    </>
  )
}

/** Mục "Buổi họp & điểm danh" trong modal tranh chấp của Admin: căn cứ phân xử, ẩn nếu rỗng */
export function MentoringMeetAdminSection({ sessions }: { sessions?: MentoringDisputeMeetSession[] | null }) {
  const { t } = useTranslation()
  if (!sessions || sessions.length === 0) return null
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-2xs">
      <h4 className="flex items-center gap-1.5 text-xs font-bold text-primary-solid">
        <Video size={14} />
        {t('mentoring.meetAdminTitle', { count: sessions.length })}
      </h4>
      <p className="text-xs text-text-subtle">{t('mentoring.meetAdminHint')}</p>
      <div className="space-y-2.5">
        {sessions.map((s) => {
          const ratio = Math.max(0, Math.min(100, s.attendanceRatio ?? 0))
          return (
            <div key={s.id} className="space-y-1.5 rounded-xl border border-border bg-surface-2/60 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-text">{s.title}</span>
                <span className="flex items-center gap-1.5">
                  <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', STATUS_STYLE[s.status] ?? STATUS_STYLE.COMPLETED)}>
                    {t(`mentoring.meetStatus_${s.status}`, s.status)}
                  </span>
                  <MeetAttendanceBadge status={s.attendanceStatus} />
                </span>
              </div>
              <p className="text-text-muted">
                {fmtDateTime(s.scheduledStartTime)} · {t('mentoring.meetDurationMin', { count: s.scheduledDurationMinutes })}
              </p>
              {s.attendanceRatio != null && (
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div className={cn('h-full rounded-full', BAR_STYLE[s.attendanceStatus])} style={{ width: `${Math.round(ratio)}%` }} />
                </div>
              )}
              <p className="text-text">
                {t('mentoring.meetAttendanceSummary', {
                  mentee: s.menteeAttendedMinutes ?? 0,
                  mentor: s.mentorAttendedMinutes ?? 0,
                  total: s.scheduledDurationMinutes,
                })}
                {s.attendanceRatio != null && <b className="ml-1 tabular-nums"> ({Math.round(ratio)}%)</b>}
              </p>
              {s.attendanceWarningNote && (
                <p className="flex items-start gap-1.5 text-warning">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {s.attendanceWarningNote}
                </p>
              )}
              <MeetMatchMethodNote method={s.matchMethod} />
            </div>
          )
        })}
      </div>
    </div>
  )
}
