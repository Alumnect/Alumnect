import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FileEdit,
  FileText,
  GitBranch,
  HardDrive,
  Link2,
  Loader2,
  MessageSquare,
  PenTool,
  Plus,
  Scale,
  Upload,
  AlertTriangle,
  Info,
  Check,
  ArrowLeft,
  ArrowRight,
  ListChecks,
  Sparkles,
  Users,
  Wallet,
  Video,
  Undo2,
} from 'lucide-react'
import { format } from 'date-fns'
import { Avatar, Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { MentoringWorkLogList } from './MentoringWorkLogList'
import { MentoringWorkLogModal } from './MentoringWorkLogModal'
import { mentoringTaskApi } from '../api/mentoringTaskApi'
import { useCreateTaskDocument, useTaskDocuments, useTaskMeetSessions, useTaskRequestAttachments } from '../hooks/useMentoringTasks'
import { MENTORING_TASK_TYPE_LABELS, MENTORING_WORKING_MODE_LABELS, formatVnd } from '../model/mentoringFlowLabels'
import { MentoringTaskBadge } from './MentoringTaskBadge'
import { MentoringMeetTab, MentoringMeetUpcoming } from './MentoringMeetTab'
import { isMeetJoinable } from '../utils/meetSessions'
import type { Message } from '@/features/message'
import type {
  MentoringTaskDetail,
  MentoringTaskDocument,
  MentoringWorkLog,
} from '../model/mentoringTaskTypes'

export type MentoringWorkspaceTab = 'overview' | 'worklogs' | 'docs' | 'requests' | 'activity' | 'meetings'

interface MentoringTaskWorkspacePanelProps {
  taskId: number
  taskDetail?: MentoringTaskDetail | null
  activeTab: MentoringWorkspaceTab
  onTabChange: (tab: MentoringWorkspaceTab) => void
  /** Tin SYSTEM thuần văn bản của chat (mới nhất trước) cho tab Hoạt động */
  activityMessages?: Message[]
  /** Các thẻ Deal Ticket / Adjustment ticket (đã dựng sẵn từ Chat for Task, mới nhất trước) */
  requestHistory?: ReactNode
  hasMoreActivity?: boolean
  isLoadingMoreActivity?: boolean
  onLoadMoreActivity?: () => void
  /** Nhãn nhóm (nếu Task thuộc Group Request), ví dụ "Nhóm A · 4 người" */
  groupLabel?: string | null
  /** Cuộn tới ticket / banner xử lý trong luồng chat */
  onScrollToTicket?: () => void
  /** Quay lại danh sách Mentoring (khi đang ở chế độ tập trung ẩn sidebar) */
  onBack?: () => void
  /** Hành động chính + menu Thao tác + nút ẩn/hiện Chat đặt ở góc phải header */
  headerActions?: ReactNode
  /** Refetch taskDetail sau khi lưu Work Log */
  onRefresh?: () => void
  className?: string
}

const errMsg = (err: unknown): string => {
  const e = err as { response?: { data?: { message?: string } }; message?: string }
  return e?.response?.data?.message || e?.message || ''
}

const fmtTime = (iso?: string | null) => {
  if (!iso) return ''
  try {
    return format(new Date(iso), 'dd/MM/yyyy HH:mm')
  } catch {
    return iso
  }
}

const fmtDate = (iso?: string | null) => {
  if (!iso) return ''
  try {
    return format(new Date(iso), 'dd/MM/yyyy')
  } catch {
    return iso
  }
}

const fmtSize = (bytes?: number | null) => {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Biến URL trong tin hệ thống (vd link Google Meet) thành liên kết bấm được */
function linkify(text: string): ReactNode[] {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noreferrer" className="font-semibold text-primary-solid underline-offset-2 hover:underline">
        {part}
      </a>
    ) : (
      part
    ),
  )
}

/** Nhận diện link theo domain để chọn icon; Google Meet có nút "Tham gia" */
function detectLink(url: string): { icon: ReactNode; isMeet: boolean } {
  let host = ''
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    /* url không hợp lệ: dùng icon mặc định */
  }
  const cls = 'h-4 w-4'
  if (host === 'meet.google.com') return { icon: <Video className={cls} />, isMeet: true }
  if (host.endsWith('zoom.us')) return { icon: <Video className={cls} />, isMeet: false }
  if (host === 'drive.google.com' || host === 'docs.google.com') return { icon: <HardDrive className={cls} />, isMeet: false }
  if (host.endsWith('github.com')) return { icon: <GitBranch className={cls} />, isMeet: false }
  if (host.endsWith('figma.com')) return { icon: <PenTool className={cls} />, isMeet: false }
  return { icon: <Link2 className={cls} />, isMeet: false }
}

/**
 * Mentoring Workspace: nội dung chính của màn Chat for Task khi Task đã kích hoạt.
 * Gồm header Task, stepper tiến độ, thống kê nhanh và các tab Tổng quan · Nhật ký · Tài liệu · Yêu cầu.
 */
export function MentoringTaskWorkspacePanel({
  taskId,
  taskDetail,
  activeTab,
  onTabChange,
  activityMessages = [],
  requestHistory,
  hasMoreActivity,
  isLoadingMoreActivity,
  onLoadMoreActivity,
  groupLabel,
  onScrollToTicket,
  onBack,
  headerActions,
  onRefresh,
  className,
}: MentoringTaskWorkspacePanelProps) {
  const { t } = useTranslation()
  const [isLogModalOpen, setIsLogModalOpen] = useState(false)
  const [editingLog, setEditingLog] = useState<MentoringWorkLog | null>(null)
  const { data: docs = [] } = useTaskDocuments(taskId)
  // Buổi họp Google Meet (lỗi/404 từ BE cũ chỉ làm danh sách rỗng)
  const { data: meetSessions = [] } = useTaskMeetSessions(taskId)
  const activeMeetCount = meetSessions.filter(isMeetJoinable).length

  const permissions = taskDetail?.permissions
  const overview = taskDetail?.overview
  // BE trả 409 khi đăng tài liệu ở các trạng thái đã đóng: ẩn nút đăng
  const isClosed = ['COMPLETED', 'CANCELLED', 'DISPUTED', 'RESOLVED'].includes(String(overview?.status ?? ''))
  const canWriteDocs = !isClosed
  // Chỉ Mentor của task, task chưa đóng mới được tạo phòng Meet
  const canCreateMeet = !isClosed && Boolean(permissions?.isMentor)
  const pendingItems = useMemo(
    () =>
      [
        taskDetail?.activeExtension,
        taskDetail?.activeAmendment,
        taskDetail?.activeSettlementProposal,
        taskDetail?.latestCompletion?.status === 'PENDING' ? taskDetail.latestCompletion : null,
        taskDetail?.activeTicket,
      ].filter(Boolean).length,
    [taskDetail],
  )

  const openAddLog = () => {
    setEditingLog(null)
    setIsLogModalOpen(true)
  }

  const tabs: { key: MentoringWorkspaceTab; label: string; badge?: number }[] = [
    { key: 'overview', label: t('mentoring.workspaceTabOverview') },
    { key: 'worklogs', label: t('mentoring.workspaceTabWorkLogs'), badge: overview?.totalWorkLogs || undefined },
    { key: 'docs', label: t('mentoring.workspaceTabDocs'), badge: docs.length || undefined },
    { key: 'requests', label: t('mentoring.workspaceTabRequests'), badge: pendingItems || undefined },
    { key: 'activity', label: t('mentoring.workspaceTabActivity') },
    { key: 'meetings', label: t('mentoring.workspaceTabMeetings'), badge: activeMeetCount || undefined },
  ]

  const overdue = Boolean(overview?.overdue ?? overview?.isOverdue)
  const daysLeft = overview?.daysRemaining
  const deadlineText = !overview?.deadline
    ? '—'
    : isClosed
      ? fmtDate(overview.deadline)
      : overdue
        ? t('mentoring.workspaceOverdueDays', { count: Math.abs(daysLeft ?? 0) })
        : t('mentoring.workspaceDaysLeft', { count: Math.max(0, daysLeft ?? 0) })

  return (
    <section
      className={cn(
        'relative flex h-full min-h-0 flex-1 flex-col rounded-[28px] border border-white/75 bg-white/75 shadow-[0_12px_40px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.05] backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70 dark:ring-white/[0.06]',
        className,
      )}
    >
      {/* Liquid Glass Header — gọn 2 tầng, không overflow-hidden để dropdown không bao giờ bị cắt */}
      <header className="relative z-30 shrink-0 rounded-t-[28px] border-b border-slate-200/60 bg-gradient-to-r from-brand-50/70 via-white/70 to-sky-50/55 px-4 py-3 backdrop-blur-xl dark:border-white/10 dark:from-brand-500/10 dark:via-slate-900/75 dark:to-sky-500/10 sm:px-5">
        {/* Hàng 1: Back · ID · Tiêu đề · Trạng thái · Deadline · Thao tác */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 max-sm:basis-full">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                title={t('common.back')}
                aria-label={t('common.back')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-text-muted shadow-xs backdrop-blur-md transition hover:bg-white hover:text-text dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="shrink-0 rounded-lg border border-slate-200/80 bg-white/80 px-2 py-0.5 text-[11px] font-bold tabular-nums text-text-muted dark:border-white/10 dark:bg-white/10">
                  Task #{taskId}
                </span>
                {overview && <MentoringTaskBadge status={overview.status} />}
                {overdue && !isClosed && (
                  <span className="rounded-full bg-danger px-2 py-0.5 text-[11px] font-semibold text-white">{t('mentoring.overdueBadge')}</span>
                )}
                {activeMeetCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onTabChange('meetings')}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200/70 bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold text-text-muted transition hover:text-text dark:border-white/10 dark:bg-white/5"
                  >
                    <Video className="h-3 w-3" />
                    {t('mentoring.meetChipCount', { count: activeMeetCount })}
                  </button>
                )}
                {overview?.deadline && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                      overdue && !isClosed
                        ? 'bg-danger-soft text-danger'
                        : 'border border-slate-200/70 bg-white/70 text-text-muted dark:border-white/10 dark:bg-white/5',
                    )}
                  >
                    <CalendarClock className="h-3 w-3" />
                    {t('mentoring.workspaceDeadlineAt', { date: fmtDate(overview.deadline) })}
                    {!isClosed && <span className="font-normal opacity-75">· {deadlineText}</span>}
                  </span>
                )}
              </div>
              <h2 className="mt-1 line-clamp-2 min-w-0 break-words font-display text-base font-bold tracking-tight text-text sm:line-clamp-1 sm:text-lg" title={overview?.taskTitle}>
                {overview?.taskTitle ?? '…'}
              </h2>
            </div>
          </div>

          {headerActions && <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:flex-wrap">{headerActions}</div>}
        </div>

        {/* Hàng 2: Mentor/Học viên (trái) · Thanh tiến trình 3 bước Liquid (phải) */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/50 dark:border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted max-sm:hidden">
            {taskDetail?.mentor && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/70 bg-white/75 py-0.5 pl-1 pr-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-white/5">
                <Avatar src={taskDetail.mentor.avatarUrl || undefined} name={taskDetail.mentor.fullName} size={18} />
                <span className="text-text-subtle">Mentor:</span>
                <b className="font-semibold text-text">{taskDetail.mentor.fullName}</b>
              </span>
            )}
            {taskDetail?.student && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/70 bg-white/75 py-0.5 pl-1 pr-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-white/5">
                <Avatar src={taskDetail.student.avatarUrl || undefined} name={taskDetail.student.fullName} size={18} />
                <span className="text-text-subtle">{t('common.student')}:</span>
                <b className="font-semibold text-text">{taskDetail.student.fullName}</b>
              </span>
            )}
            {groupLabel && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/70 bg-white/75 px-2.5 py-0.5 font-medium text-text-muted dark:border-white/10 dark:bg-white/5">
                <Users className="h-3.5 w-3.5" />
                {groupLabel}
              </span>
            )}
          </div>

          {overview && <InlineStepper stage={overview.uiStage} percent={overview.progressPercentage} />}
        </div>
      </header>

      {/* Floating Liquid Segmented Tabs (desktop) */}
      <div className="hidden shrink-0 items-center justify-between gap-2 border-b border-slate-200/50 bg-white/40 px-4 py-2 backdrop-blur-md dark:border-white/[0.07] dark:bg-white/[0.02] lg:flex sm:px-5">
        <div
          className="inline-flex items-center gap-1 rounded-2xl bg-slate-900/[0.045] p-1 ring-1 ring-inset ring-slate-900/[0.04] dark:bg-white/[0.06] dark:ring-white/[0.06]"
          role="tablist"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="workspace-tabpanel"
                id={`workspace-tab-${tab.key}`}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
                  e.preventDefault()
                  const i = tabs.findIndex((x) => x.key === tab.key)
                  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
                  onTabChange(next.key)
                  document.getElementById(`workspace-tab-${next.key}`)?.focus()
                }}
                onClick={() => onTabChange(tab.key)}
                className={cn(
                  'relative flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all duration-200',
                  active
                    ? 'bg-white text-text shadow-[0_2px_8px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/[0.06] dark:bg-white/15 dark:text-white dark:ring-white/10'
                    : 'text-text-muted hover:text-text',
                )}
              >
                {tab.label}
                {!!tab.badge && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10px] font-bold leading-4 tabular-nums',
                      tab.key === 'requests' && !isClosed
                        ? 'bg-danger text-white'
                        : active
                          ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/25 dark:text-brand-300'
                          : 'bg-slate-200/80 text-text-muted dark:bg-white/10',
                    )}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Chỉ vùng này cuộn */}
      <div id="workspace-tabpanel" role="tabpanel" aria-labelledby={`workspace-tab-${activeTab}`} className="min-h-0 flex-1 overflow-y-auto p-4 chat-scrollbar sm:p-5">
        {activeTab === 'overview' && (
          <OverviewTab
            taskId={taskId}
            detail={taskDetail}
            docs={docs}
            pendingItems={pendingItems}
            isClosed={isClosed}
            onTabChange={onTabChange}
            onAddWorkLog={openAddLog}
            canCreateMeet={canCreateMeet}
          />
        )}
        {activeTab === 'worklogs' && (
          <MentoringWorkLogList
            taskId={taskId}
            workLogs={taskDetail?.workLogs ?? []}
            canAddWorkLog={!isClosed && permissions?.canAddWorkLog}
            canConfirmWorkLog={!isClosed && permissions?.canConfirmWorkLog}
            isStudent={permissions?.isStudent}
            onAddWorkLog={openAddLog}
            onEditWorkLog={(log) => {
              setEditingLog(log)
              setIsLogModalOpen(true)
            }}
          />
        )}
        {activeTab === 'docs' && <DocumentsTab taskId={taskId} canWrite={canWriteDocs} />}
        {activeTab === 'requests' && <RequestsTab detail={taskDetail} onScrollToTicket={onScrollToTicket} history={requestHistory} />}
        {activeTab === 'meetings' && (
          <MentoringMeetTab
            taskId={taskId}
            taskTitle={overview?.taskTitle ?? ''}
            canCreate={canCreateMeet}
            workingMode={overview?.workingMode}
          />
        )}
        {activeTab === 'activity' && (
          <ActivityTab
            items={activityMessages}
            hasMore={hasMoreActivity}
            isLoadingMore={isLoadingMoreActivity}
            onLoadMore={onLoadMoreActivity}
          />
        )}
      </div>

      <MentoringWorkLogModal
        isOpen={isLogModalOpen}
        onClose={() => {
          setIsLogModalOpen(false)
          setEditingLog(null)
        }}
        taskId={taskId}
        editingLog={editingLog}
        onSuccess={() => onRefresh?.()}
      />
    </section>
  )
}

/* ---------------------------------- Tab Tổng quan ---------------------------------- */

/** Stepper mảnh Liquid trong header: 3 bước tròn nối bằng line + % tiến độ */
function InlineStepper({ stage, percent }: { stage: string; percent: number }) {
  const { t } = useTranslation()
  const steps = [
    { key: 'PREPARATION', label: t('mentoring.workspaceStepPrep'), full: t('mentoring.stagePreparation', 'Chuẩn bị') },
    { key: 'IN_PROGRESS', label: t('mentoring.workspaceStepDoing'), full: t('mentoring.stageInProgress', 'Đang thực hiện') },
    { key: 'ENDING', label: t('mentoring.workspaceStepEnd'), full: t('mentoring.stageCompletion', 'Kết thúc & Nghiệm thu') },
  ]
  const current = Math.max(0, steps.findIndex((x) => x.key === stage))
  return (
    <div className="flex items-center gap-2 rounded-full border border-slate-200/75 bg-white/80 px-3 py-1 shadow-[0_1px_4px_rgba(15,23,42,0.04)] backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06]">
      <ol className="flex items-center gap-1.5">
        {steps.map((st, i) => {
          const done = i < current
          const isCur = i === current
          return (
            <li key={st.key} className="flex items-center" title={st.full}>
              <span
                className={cn(
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                  done
                    ? 'bg-success text-white'
                    : isCur
                      ? 'bg-primary-solid text-on-primary ring-2 ring-brand-500/25'
                      : 'bg-slate-200/90 text-text-subtle dark:bg-white/15',
                )}
              >
                {done ? <Check className="h-2.5 w-2.5" /> : i + 1}
              </span>
              <span
                className={cn(
                  'ml-1 whitespace-nowrap text-[11.5px]',
                  isCur ? 'font-bold text-text' : done ? 'font-medium text-text-muted' : 'text-text-subtle',
                  !isCur && 'max-md:hidden',
                )}
              >
                {st.label}
              </span>
              {i < steps.length - 1 && (
                <span className={cn('mx-1.5 h-px w-4 rounded-full', done ? 'bg-success' : 'bg-slate-200 dark:bg-white/15')} />
              )}
            </li>
          )
        })}
      </ol>
      <span className="ml-1 shrink-0 rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-brand-700 dark:bg-brand-500/20 dark:text-brand-300">
        {percent}%
      </span>
    </div>
  )
}

function OverviewCard({ title, icon, children, className }: { title: string; icon: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-200/70 bg-white/80 p-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)] backdrop-blur-md transition hover:border-slate-300/80 dark:border-white/10 dark:bg-white/[0.03]',
        className,
      )}
    >
      <h4 className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-text-subtle">
        {icon}
        {title}
      </h4>
      {children}
    </div>
  )
}

function OverviewTab({
  taskId,
  detail,
  docs,
  pendingItems,
  isClosed,
  onTabChange,
  onAddWorkLog,
  canCreateMeet,
}: {
  taskId: number
  detail?: MentoringTaskDetail | null
  docs: MentoringTaskDocument[]
  pendingItems: number
  isClosed: boolean
  onTabChange: (tab: MentoringWorkspaceTab) => void
  onAddWorkLog: () => void
  canCreateMeet: boolean
}) {
  const { t } = useTranslation()
  const overview = detail?.overview
  const perms = detail?.permissions
  const deal = detail?.deal
  const logs = detail?.workLogs ?? []
  const pendingLogs = logs.filter((l) => l.status === 'PENDING_CONFIRMATION').length

  // Việc cần làm tiếp theo: suy ra từ quyền + dữ liệu, chỉ điều hướng tới tab/hành động sẵn có
  const next: { text: string; action?: { label: string; onClick: () => void } } = (() => {
    if (isClosed) return { text: t('mentoring.workspaceNextClosed') }
    if (perms?.canConfirmCompletion && detail?.latestCompletion) {
      return {
        text: t('mentoring.workspaceNextCompletion'),
        action: { label: t('mentoring.workspaceGoRequests'), onClick: () => onTabChange('requests') },
      }
    }
    if (pendingItems > 0) {
      return {
        text: t('mentoring.workspaceNextRequests', { count: pendingItems }),
        action: { label: t('mentoring.workspaceGoRequests'), onClick: () => onTabChange('requests') },
      }
    }
    if (perms?.isStudent && pendingLogs > 0) {
      return {
        text: t('mentoring.workspaceNextConfirmLogs', { count: pendingLogs }),
        action: { label: t('mentoring.workspaceGoWorkLogs'), onClick: () => onTabChange('worklogs') },
      }
    }
    if (perms?.canAddWorkLog) {
      return { text: t('mentoring.workspaceNextAddLog'), action: { label: t('mentoring.workspaceAddLogBtn'), onClick: onAddWorkLog } }
    }
    return { text: t('mentoring.workspaceNextNone') }
  })()

  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
      <div className="space-y-4">
      <OverviewCard
        title={t('mentoring.workspaceNextTitle')}
        icon={<Sparkles className="h-4 w-4" />}
        className="border-primary-soft-border bg-brand-50/60 dark:bg-brand-500/10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-text">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-text-subtle" />
            {next.text}
          </p>
          {next.action && (
            <Button size="sm" onClick={next.action.onClick} rightIcon={<ArrowRight className="h-3.5 w-3.5" />} className="h-9 rounded-xl text-xs">
              {next.action.label}
            </Button>
          )}
        </div>
      </OverviewCard>

      <OverviewCard title={t('mentoring.workspaceScopeTitle')} icon={<FileText className="h-4 w-4" />}>
        <p className="whitespace-pre-wrap text-sm text-text">{overview?.taskScope || deal?.taskScope || '—'}</p>
        {deal?.expectedResult && (
          <>
            <p className="mt-3 text-xs font-semibold text-text-subtle">{t('mentoring.workspaceExpectedResult')}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-text-muted">{deal.expectedResult}</p>
          </>
        )}
        {(overview?.taskType || overview?.workingMode) && (
          <p className="mt-3 text-xs text-text-subtle">
            {[MENTORING_TASK_TYPE_LABELS[overview?.taskType ?? ''], MENTORING_WORKING_MODE_LABELS[overview?.workingMode ?? '']]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </OverviewCard>
      </div>

      <div className="space-y-4">

      <OverviewCard title={t('mentoring.meetUpcomingTitle')} icon={<Video className="h-4 w-4" />}>
        <MentoringMeetUpcoming
          taskId={taskId}
          taskTitle={overview?.taskTitle ?? ''}
          canCreate={canCreateMeet}
          workingMode={overview?.workingMode}
          onOpenTab={() => onTabChange('meetings')}
        />
      </OverviewCard>

      <OverviewCard title={t('mentoring.workspaceDealTitle')} icon={<Wallet className="h-4 w-4" />}>
        <dl className="space-y-2.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-text-subtle">{t('mentoring.workspaceAgreedPrice')}</dt>
            <dd className="font-bold text-text">{formatVnd(overview?.agreedPrice)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-text-subtle">{t('mentoring.workspaceEscrow')}</dt>
            <dd className="font-bold text-text">{formatVnd(overview?.escrowBalance ?? 0)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-text-subtle">{t('mentoring.workspaceStatDeadline')}</dt>
            <dd className="font-bold text-text">{overview?.deadline ? fmtDate(overview.deadline) : '—'}</dd>
          </div>
        </dl>
      </OverviewCard>

      <OverviewCard title={t('mentoring.workspaceRecentLogs')} icon={<ListChecks className="h-4 w-4" />}>
        {logs.length === 0 ? (
          <p className="text-xs text-text-subtle">{t('mentoring.workspaceNoLogs')}</p>
        ) : (
          <ul className="space-y-2">
            {[...logs]
              .sort((a, b) => (b.logDate || '').localeCompare(a.logDate || ''))
              .slice(0, 3)
              .map((l) => (
                <li key={l.id} className="flex items-start gap-2 text-xs">
                  <span className="shrink-0 font-semibold tabular-nums text-text-muted">{fmtDate(l.logDate)}</span>
                  <span className="line-clamp-1 min-w-0 flex-1 text-text">{l.description}</span>
                  <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-text-muted">
                    {t(`mentoring.workspaceLogStatus_${l.status}`, l.status)}
                  </span>
                </li>
              ))}
          </ul>
        )}
        <button type="button" onClick={() => onTabChange('worklogs')} className="mt-3 text-xs font-semibold text-primary-solid hover:underline">
          {t('mentoring.workspaceViewAll')}
        </button>
      </OverviewCard>

      <OverviewCard title={t('mentoring.workspaceRecentDocs')} icon={<FileText className="h-4 w-4" />}>
        {docs.length === 0 ? (
          <p className="text-xs text-text-subtle">{t('mentoring.workspaceTaskDocsEmpty')}</p>
        ) : (
          <ul className="space-y-2">
            {docs.slice(0, 3).map((d) => (
              <DocumentItem key={d.id} doc={d} />
            ))}
          </ul>
        )}
        <button type="button" onClick={() => onTabChange('docs')} className="mt-3 text-xs font-semibold text-primary-solid hover:underline">
          {t('mentoring.workspaceViewAll')}
        </button>
      </OverviewCard>
      </div>
    </div>
  )
}

/* ---------------------------------- Tab Tài liệu ---------------------------------- */

function DocumentsTab({ taskId, canWrite }: { taskId: number; canWrite: boolean }) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const { data: docs = [], isLoading, isError } = useTaskDocuments(taskId)
  const createDoc = useCreateTaskDocument(taskId)

  // Tài liệu ban đầu: đính kèm của Request gốc, đọc theo Task
  const { data: initialAttachments = [] } = useTaskRequestAttachments(taskId)

  const [uploadState, setUploadState] = useState<{ name: string; percent: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setUploadState({ name: file.name, percent: 0 })
    let uploaded
    try {
      uploaded = await mentoringTaskApi.uploadTaskDocumentFile(file, (percent) =>
        setUploadState({ name: file.name, percent }),
      )
    } catch (err) {
      setUploadState(null)
      setError(t('mentoring.workspaceUploadFailed', { reason: errMsg(err) || t('mentoring.uploadFileError') }))
      return
    }
    try {
      await createDoc.mutateAsync({
        docType: 'FILE',
        title: file.name,
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        fileSize: uploaded.fileSize,
        fileType: uploaded.fileType,
      })
    } catch (err) {
      setError(t('mentoring.workspaceUploadFailedSave', { reason: errMsg(err) }))
    } finally {
      setUploadState(null)
    }
  }

  const handleSaveLink = async () => {
    setError(null)
    const title = linkTitle.trim()
    const url = linkUrl.trim()
    if (!title) {
      setError(t('mentoring.workspaceLinkTitleRequired'))
      return
    }
    if (!/^https?:\/\/\S+$/i.test(url)) {
      setError(t('mentoring.workspaceLinkUrlInvalid'))
      return
    }
    try {
      await createDoc.mutateAsync({ docType: 'LINK', title, fileUrl: url })
      setLinkOpen(false)
      setLinkTitle('')
      setLinkUrl('')
    } catch (err) {
      setError(t('mentoring.workspaceUploadFailedSave', { reason: errMsg(err) }))
    }
  }

  const uploading = uploadState !== null

  return (
    <div className="space-y-5">
      {/* Khu vực 1: chỉ đọc */}
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-subtle">
          {t('mentoring.workspaceInitialDocs')}
        </h4>
        {initialAttachments.length === 0 ? (
          <p className="rounded-2xl bg-surface-2 p-3 text-xs text-text-subtle">{t('mentoring.workspaceInitialDocsEmpty')}</p>
        ) : (
          <ul className="space-y-2">
            {initialAttachments.map((a) => (
              <li key={a.id}>
                <a
                  href={a.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-2xl border border-border p-2.5 text-xs transition hover:bg-surface-2"
                >
                  <FileText className="h-4 w-4 shrink-0 text-text-subtle" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-text">{a.fileName}</span>
                    <span className="text-text-subtle">{fmtSize(a.fileSize)}</span>
                  </span>
                  <Download className="h-4 w-4 shrink-0 text-text-subtle" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Khu vực 2: tài liệu của task (không có xóa) */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-text-subtle">{t('mentoring.workspaceTaskDocs')}</h4>
          {canWrite && (
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                leftIcon={<Upload className="h-3.5 w-3.5" />}
                className="h-8 rounded-xl text-xs"
              >
                {t('mentoring.workspaceUploadFile')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setLinkOpen((v) => !v)}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                className="h-8 rounded-xl text-xs"
              >
                {t('mentoring.workspaceAddLink')}
              </Button>
              <input ref={fileInputRef} type="file" className="hidden" onChange={handlePickFile} />
            </div>
          )}
        </div>

        {uploadState && (
          <div className="mb-2 rounded-2xl bg-surface-2 p-2.5 text-xs text-text-muted">
            <div className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="truncate">
                {t('mentoring.workspaceUploading', { name: uploadState.name, percent: uploadState.percent })}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-primary-solid transition-all" style={{ width: `${uploadState.percent}%` }} />
            </div>
          </div>
        )}
        {error && <p className="mb-2 rounded-2xl bg-danger-soft p-2.5 text-xs text-danger">{error}</p>}

        {linkOpen && (
          <div className="mb-2 space-y-2 rounded-2xl border border-border p-2.5">
            <input
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder={t('mentoring.workspaceLinkTitle')}
              maxLength={255}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text outline-none focus:border-primary-solid"
            />
            <input
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder={t('mentoring.workspaceLinkUrl')}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-text outline-none focus:border-primary-solid"
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setLinkOpen(false)} className="h-8 rounded-xl text-xs">
                {t('mentoring.workspaceCancel')}
              </Button>
              <Button size="sm" onClick={handleSaveLink} disabled={createDoc.isPending} className="h-8 rounded-xl text-xs">
                {t('mentoring.workspaceSave')}
              </Button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="h-16 animate-pulse rounded-2xl bg-muted" />
        ) : isError ? (
          <p className="rounded-2xl bg-danger-soft p-3 text-xs text-danger">{t('mentoring.workspaceLoadError')}</p>
        ) : docs.length === 0 ? (
          <p className="rounded-2xl bg-surface-2 p-3 text-xs text-text-subtle">{t('mentoring.workspaceTaskDocsEmpty')}</p>
        ) : (
          <ul className="grid gap-2 xl:grid-cols-2">
            {docs.map((d) => (
              <DocumentItem key={d.id} doc={d} />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function DocumentItem({ doc }: { doc: MentoringTaskDocument }) {
  const { t } = useTranslation()
  const isLink = doc.docType === 'LINK'
  const link = isLink ? detectLink(doc.fileUrl) : null
  return (
    <li className="flex items-center gap-2 rounded-2xl border border-border p-2.5 text-xs">
      <span className="shrink-0 text-text-subtle">{link ? link.icon : <FileText className="h-4 w-4" />}</span>
      <span className="min-w-0 flex-1">
        <a href={doc.fileUrl} target="_blank" rel="noreferrer" className="block truncate font-semibold text-text hover:underline">
          {doc.title}
        </a>
        <span className="flex items-center gap-1.5 text-text-subtle">
          <Avatar src={doc.uploaderAvatar || undefined} name={doc.uploaderName} size={16} />
          <span className="truncate">
            {t('mentoring.workspaceUploadedBy', { name: doc.uploaderName, time: fmtTime(doc.createdAt) })}
            {!isLink && doc.fileSize ? ` · ${fmtSize(doc.fileSize)}` : ''}
          </span>
        </span>
      </span>
      {link?.isMeet ? (
        <a
          href={doc.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 rounded-xl bg-primary-solid px-2.5 py-1.5 font-semibold text-on-primary"
        >
          {t('mentoring.workspaceJoinMeet')}
        </a>
      ) : (
        <a href={doc.fileUrl} target="_blank" rel="noreferrer" aria-label={t('mentoring.workspaceOpen')} className="shrink-0 text-text-subtle hover:text-text">
          {isLink ? <ExternalLink className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        </a>
      )}
    </li>
  )
}

/* ---------------------------------- Tab Yêu cầu ---------------------------------- */

function RequestsTab({
  detail,
  onScrollToTicket,
  history,
}: {
  detail?: MentoringTaskDetail | null
  onScrollToTicket?: () => void
  history?: ReactNode
}) {
  const { t } = useTranslation()
  const statusLabel = (s?: string | null) => (s ? t(`mentoring.workspaceStatus_${s}`, s) : '')

  const cards: { key: string; icon: ReactNode; type: string; status?: string | null; from?: string | null; lines: string[] }[] = []

  const ext = detail?.activeExtension
  if (ext) {
    cards.push({
      key: 'ext',
      icon: <CalendarClock className="h-4 w-4" />,
      type: t('mentoring.workspaceReqExtension'),
      status: ext.status,
      from: ext.createdByName,
      lines: [t('mentoring.workspaceNewDeadline', { date: fmtTime(ext.proposedDeadline) }), ext.reason],
    })
  }
  const am = detail?.activeAmendment
  if (am) {
    cards.push({
      key: 'am',
      icon: <FileEdit className="h-4 w-4" />,
      type: t('mentoring.workspaceReqAmendment'),
      status: am.status,
      from: am.createdByName,
      lines: [
        ...(am.additionalAmount ? [t('mentoring.workspaceAdditionalAmount', { amount: formatVnd(am.additionalAmount) })] : []),
        ...(am.newDeadline ? [t('mentoring.workspaceNewDeadline', { date: fmtTime(am.newDeadline) })] : []),
        am.reason,
      ],
    })
  }
  const st = detail?.activeSettlementProposal
  if (st) {
    cards.push({
      key: 'st',
      icon: <Undo2 className="h-4 w-4" />,
      type: t('mentoring.workspaceReqSettlement'),
      status: st.status,
      from: st.createdByName,
      lines: [
        t('mentoring.workspaceMentorAmount', { amount: formatVnd(st.mentorAmount) }),
        t('mentoring.workspaceStudentRefund', { amount: formatVnd(st.studentRefund) }),
        st.reason,
      ],
    })
  }
  const co = detail?.latestCompletion
  if (co) {
    cards.push({
      key: 'co',
      icon: <CheckCircle2 className="h-4 w-4" />,
      type: t('mentoring.workspaceReqCompletion'),
      status: co.status,
      from: co.submittedBy?.fullName,
      lines: [co.finalSummary],
    })
  }
  const tk = detail?.activeTicket
  if (tk) {
    cards.push({
      key: 'tk',
      icon: <Scale className="h-4 w-4" />,
      type: `${t('mentoring.workspaceReqTicket')} ${tk.ticketCode ?? ''}`.trim(),
      status: tk.status,
      from: tk.createdByName ?? tk.createdBy?.fullName,
      lines: [tk.title],
    })
  }

  if (cards.length === 0 && !history) {
    return <p className="rounded-2xl bg-surface-2 p-4 text-center text-xs text-text-subtle">{t('mentoring.workspaceNoRequests')}</p>
  }

  return (
    <div className="space-y-6">
    {cards.length > 0 && (
    <div>
    <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-subtle">{t('mentoring.workspacePendingTitle')}</h4>
    <ul className="grid gap-3 xl:grid-cols-2">
      {cards.map((c) => (
        <li key={c.key} className="rounded-2xl border border-border p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-text">
              <span className="text-text-subtle">{c.icon}</span>
              {c.type}
            </span>
            <span className="rounded-full bg-surface-3 px-2 py-0.5 font-semibold text-text-muted">{statusLabel(c.status)}</span>
          </div>
          {c.from && <p className="mt-1.5 text-text-subtle">{t('mentoring.workspaceFrom', { name: c.from })}</p>}
          {c.lines.filter(Boolean).map((l, i) => (
            <p key={i} className="mt-1 line-clamp-3 whitespace-pre-wrap text-text-muted">
              {l}
            </p>
          ))}
          {onScrollToTicket && (
            <Button
              size="sm"
              variant="outline"
              onClick={onScrollToTicket}
              leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
              className="mt-2.5 h-8 w-full rounded-xl text-xs"
            >
              {t('mentoring.workspaceViewInChat')}
            </Button>
          )}
        </li>
      ))}
    </ul>
    </div>
    )}
    {history && (
      <div>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-text-subtle">{t('mentoring.workspaceHistoryTitle')}</h4>
        <div className="space-y-3">{history}</div>
      </div>
    )}
    </div>
  )
}

/* ---------------------------------- Tab Hoạt động ---------------------------------- */

/** Chọn icon theo nội dung thông báo hệ thống (đoán ngắn gọn, mặc định icon chung) */
function activityIcon(content?: string | null): ReactNode {
  const c = (content ?? '').toLowerCase()
  const cls = 'h-4 w-4'
  if (/tranh chấp|khiếu nại|dispute|hủy|từ chối|reject|cancel/.test(c)) return <AlertTriangle className={cn(cls, 'text-danger')} />
  if (/thanh toán|xác nhận|nghiệm thu|hoàn thành|kích hoạt|payment|confirm|complet|activat/.test(c)) return <CheckCircle2 className={cn(cls, 'text-success')} />
  return <Info className={cn(cls, 'text-text-subtle')} />
}

function ActivityTab({
  items,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  items: Message[]
  hasMore?: boolean
  isLoadingMore?: boolean
  onLoadMore?: () => void
}) {
  const { t } = useTranslation()
  if (items.length === 0) {
    return (
      <div className="rounded-2xl bg-surface-2 p-6 text-center text-sm text-text-subtle">
        {t('mentoring.workspaceNoActivity')}
        {hasMore && onLoadMore && (
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={onLoadMore} disabled={isLoadingMore} className="h-8 rounded-xl text-xs">
              {t('mentoring.workspaceLoadMore')}
            </Button>
          </div>
        )}
      </div>
    )
  }
  return (
    <div>
      <ol className="relative space-y-4 border-l border-border pl-5">
        {items.map((m) => (
          <li key={m.id} className="relative">
            <span className="absolute -left-[31px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface">
              {activityIcon(m.content)}
            </span>
            <p className="text-xs font-semibold tabular-nums text-text-subtle">{fmtTime(m.createdAt)}</p>
            <p className="mt-0.5 whitespace-pre-line break-words text-sm text-text">{linkify(m.content ?? '')}</p>
          </li>
        ))}
      </ol>
      {hasMore && onLoadMore && (
        <div className="mt-4 text-center">
          <Button size="sm" variant="outline" onClick={onLoadMore} disabled={isLoadingMore} className="h-8 rounded-xl text-xs">
            {isLoadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('mentoring.workspaceLoadMore')}
          </Button>
        </div>
      )}
    </div>
  )
}
