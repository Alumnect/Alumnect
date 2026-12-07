import { useMemo, useState } from 'react'
import { format, differenceInCalendarDays } from 'date-fns'
import {
  Briefcase,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Handshake,
  MessageSquare,
  Search,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Avatar, EmptyState } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useConversations, type Conversation } from '@/features/message'
import {
  MentorPageHeader,
  MentoringTermsGate,
  MentoringTaskBadge,
  useMyTasks,
  type MentoringTask,
} from '@/features/mentorship'

type HubFilter = 'all' | 'active' | 'preparation' | 'closed' | 'negotiating'

const ACTIVE_STATUSES = ['IN_PROGRESS', 'SUBMITTED']
const CLOSED_STATUSES = ['COMPLETED', 'CANCELLED', 'DISPUTED', 'RESOLVED']

/** Một mục trên trang: Task đã kích hoạt (kèm conversation nếu có) hoặc cuộc thương lượng chưa có Task */
type HubItem =
  | { kind: 'task'; key: string; task: MentoringTask; conversation?: Conversation; activityAt: number }
  | { kind: 'negotiation'; key: string; conversation: Conversation; activityAt: number }

const toTime = (iso?: string | null) => (iso ? new Date(iso).getTime() || 0 : 0)

function getTaskTopBarTone(status: string): string {
  switch (status) {
    case 'IN_PROGRESS':
    case 'SUBMITTED':
      return 'from-brand-500 to-amber-400'
    case 'PREPARATION':
      return 'from-sky-500 to-cyan-400'
    case 'COMPLETED':
    case 'RESOLVED':
      return 'from-emerald-500 to-teal-400'
    case 'DISPUTED':
      return 'from-rose-500 to-orange-400'
    default:
      return 'from-slate-300 to-slate-400 dark:from-slate-700 dark:to-slate-600'
  }
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-solid px-1.5 text-[11px] font-bold tabular-nums text-on-primary shadow-2xs">
      {count}
    </span>
  )
}

function LastMessageLine({ conversation }: { conversation?: Conversation }) {
  const { t } = useTranslation()
  const hasUnread = (conversation?.unreadCount ?? 0) > 0
  return (
    <div
      className={cn(
        'mt-3.5 flex w-full min-w-0 items-center gap-2 rounded-2xl border px-3 py-2 text-xs',
        hasUnread
          ? 'border-primary-soft-border bg-primary-soft/50 text-text'
          : 'border-slate-200/70 bg-surface-2/65 text-text-subtle dark:border-white/[0.08] dark:bg-white/[0.03]',
      )}
    >
      <MessageSquare className={cn('h-3.5 w-3.5 shrink-0', hasUnread ? 'text-primary-solid' : 'text-text-subtle')} />
      <span className={cn('min-w-0 flex-1 truncate', hasUnread && 'font-semibold text-text')}>
        {conversation?.lastMessage || t('mentoring.hubNoMessages')}
      </span>
      {conversation?.lastMessageAt && (
        <span className="shrink-0 text-[11px] tabular-nums text-text-subtle">
          {format(new Date(conversation.lastMessageAt), 'dd/MM · HH:mm')}
        </span>
      )}
      <UnreadBadge count={conversation?.unreadCount ?? 0} />
    </div>
  )
}

function TaskCard({
  task,
  conversation,
  myId,
  onOpen,
}: {
  task: MentoringTask
  conversation?: Conversation
  myId: number
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const isStudentMe = task.studentId === myId
  const partnerName = (isStudentMe ? task.mentorName : task.studentName) || ''
  const partnerAvatar = isStudentMe ? task.mentorAvatar : task.studentAvatar
  const closed = CLOSED_STATUSES.includes(task.status)
  const days = differenceInCalendarDays(new Date(task.deadline), new Date())
  const overdue = !closed && days < 0
  const progress = Math.min(100, Math.max(0, task.progressPercentage ?? 0))
  const hasUnread = (conversation?.unreadCount ?? 0) > 0

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group relative flex w-full min-w-0 flex-col overflow-hidden rounded-3xl border bg-surface p-4 text-left shadow-[0_2px_12px_rgba(15,23,42,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-soft-border hover:shadow-md sm:p-5',
        hasUnread ? 'border-primary-soft-border ring-1 ring-primary-solid/15' : 'border-border',
      )}
    >
      {/* Dải nhấn màu trạng thái mảnh trên đỉnh card */}
      <span
        aria-hidden
        className={cn('pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r', getTaskTopBarTone(task.status))}
      />

      {/* Hàng 1: Mã Task + Trạng thái */}
      <div className="flex w-full min-w-0 items-center justify-between gap-2">
        <span className="inline-flex items-center rounded-lg border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-bold tabular-nums text-text-muted">
          Task #{task.id}
        </span>
        <MentoringTaskBadge status={task.status} className="shrink-0" />
      </div>

      {/* Hàng 2: Tiêu đề Task */}
      <p className="mt-2.5 line-clamp-2 w-full break-words font-display text-base font-bold leading-snug text-text transition-colors group-hover:text-primary-solid">
        {task.taskTitle}
      </p>

      {/* Hàng 3: Đối tác tham gia */}
      <div className="mt-3 flex w-full min-w-0 items-center gap-2 text-xs text-text-muted">
        <Avatar src={partnerAvatar || undefined} name={partnerName || '?'} size={26} />
        <span className="min-w-0 truncate font-semibold text-text">{partnerName}</span>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
            isStudentMe
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300'
              : 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300',
          )}
        >
          {isStudentMe ? 'Mentor' : t('common.student')}
        </span>
      </div>

      {/* Hàng 4: Thanh tiến độ */}
      <div className="mt-3.5 w-full space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-text-subtle">{t('mentoring.workspaceStatProgress')}</span>
          <span className="font-bold tabular-nums text-text">{progress}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              task.status === 'COMPLETED' || task.status === 'RESOLVED'
                ? 'bg-emerald-500'
                : closed
                  ? 'bg-text-subtle'
                  : 'bg-primary-solid',
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Hàng 5: Hạn chót & Nhật ký chờ xác nhận */}
      <div className="mt-3 flex w-full flex-wrap items-center gap-1.5 text-xs">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
            overdue
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300'
              : 'border-border bg-surface-2/80 text-text-muted',
          )}
        >
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          <span className="tabular-nums">{format(new Date(task.deadline), 'dd/MM/yyyy')}</span>
          {!closed &&
            ` · ${overdue ? t('mentoring.workspaceOverdueDays', { count: Math.abs(days) }) : t('mentoring.workspaceDaysLeft', { count: days })}`}
        </span>
        {!closed && (task.pendingWorkLogs ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
            <ClipboardList className="h-3.5 w-3.5 shrink-0" />
            {t('mentoring.hubPendingLogs', { count: task.pendingWorkLogs })}
          </span>
        )}
      </div>

      {/* Hàng 6: Tin nhắn gần nhất */}
      <LastMessageLine conversation={conversation} />

      {/* Footer CTA */}
      <div className="mt-3.5 flex w-full items-center justify-between border-t border-border/60 pt-3">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-solid">
          {t('mentoring.hubOpenWorkspace')}
          <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  )
}

function NegotiationCard({ conversation, onOpen }: { conversation: Conversation; onOpen: () => void }) {
  const { t } = useTranslation()
  const hasUnread = (conversation.unreadCount ?? 0) > 0
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        'group flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-dashed bg-surface p-4 text-left shadow-[0_2px_10px_rgba(15,23,42,0.02)] transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md sm:p-5',
        hasUnread
          ? 'border-amber-400 ring-1 ring-amber-400/20'
          : 'border-amber-300/80 dark:border-amber-800/60',
      )}
    >
      <div className="w-full min-w-0">
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
            <Handshake className="h-3 w-3 shrink-0" />
            {t('mentoring.hubNegotiating')}
          </span>
          <UnreadBadge count={conversation.unreadCount ?? 0} />
        </div>

        <div className="mt-3 flex w-full min-w-0 items-center gap-3">
          <Avatar src={conversation.recipientAvatar || undefined} name={conversation.recipientName} size={42} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-sm font-bold text-text transition-colors group-hover:text-primary-solid">
              {conversation.recipientName}
            </p>
            <p className="mt-0.5 truncate text-xs text-text-subtle">
              {t('mentoring.hubOpenNegotiation')}
            </p>
          </div>
        </div>

        <LastMessageLine conversation={conversation} />
      </div>

      <div className="mt-3.5 flex w-full items-center justify-between border-t border-border/60 pt-3">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-solid">
          {t('mentoring.hubOpenNegotiation')}
          <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </button>
  )
}

function MentoringMessagesContent() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const myId = Number(useAuthStore((s) => s.user?.id)) || 0
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<HubFilter>('all')

  const { data: conversations = [], isLoading: loadingConv } = useConversations('primary', 'MENTORING')
  // Danh sách Task của tôi (một lần, không gọi chi tiết từng Task); tối đa 100 Task gần nhất
  const { data: taskPage, isLoading: loadingTasks } = useMyTasks(undefined, undefined, 0, 100)
  const isLoading = loadingConv || loadingTasks

  const items = useMemo<HubItem[]>(() => {
    const tasks = taskPage?.content ?? []
    const convById = new Map(conversations.map((c) => [Number(c.id), c]))
    const usedConv = new Set<number>()
    const result: HubItem[] = tasks.map((task) => {
      const conversation =
        (task.conversationId != null ? convById.get(task.conversationId) : undefined) ??
        conversations.find((c) => c.mentoringTaskId === task.id)
      if (conversation) usedConv.add(Number(conversation.id))
      return {
        kind: 'task',
        key: `task-${task.id}`,
        task,
        conversation,
        activityAt: Math.max(toTime(conversation?.lastMessageAt), toTime(task.updatedAt)),
      }
    })
    conversations.forEach((c) => {
      if (usedConv.has(Number(c.id)) || c.mentoringTaskId != null) return
      result.push({ kind: 'negotiation', key: `conv-${c.id}`, conversation: c, activityAt: toTime(c.lastMessageAt) })
    })
    const unread = (it: HubItem) => (it.conversation?.unreadCount ?? 0) > 0
    return result.sort((a, b) => Number(unread(b)) - Number(unread(a)) || b.activityAt - a.activityAt)
  }, [taskPage, conversations])

  const counts = useMemo(() => {
    const c = { all: items.length, active: 0, preparation: 0, closed: 0, negotiating: 0 }
    items.forEach((it) => {
      if (it.kind === 'negotiation') c.negotiating++
      else if (it.task.status === 'PREPARATION') c.preparation++
      else if (ACTIVE_STATUSES.includes(it.task.status)) c.active++
      else c.closed++
    })
    return c
  }, [items])

  const stats = useMemo(() => {
    let pendingLogs = 0
    let unread = 0
    items.forEach((it) => {
      unread += it.conversation?.unreadCount ?? 0
      if (it.kind === 'task' && !CLOSED_STATUSES.includes(it.task.status)) pendingLogs += it.task.pendingWorkLogs ?? 0
    })
    return { pendingLogs, unread }
  }, [items])

  const visible = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('vi')
    return items.filter((it) => {
      if (filter === 'negotiating' && it.kind !== 'negotiation') return false
      if (filter !== 'all' && filter !== 'negotiating') {
        if (it.kind !== 'task') return false
        const s = it.task.status
        if (filter === 'active' && !ACTIVE_STATUSES.includes(s)) return false
        if (filter === 'preparation' && s !== 'PREPARATION') return false
        if (filter === 'closed' && !CLOSED_STATUSES.includes(s)) return false
      }
      if (!keyword) return true
      const hay =
        it.kind === 'task'
          ? [it.task.taskTitle, it.task.mentorName, it.task.studentName]
          : [it.conversation.recipientName]
      return hay.some((x) => (x ?? '').toLocaleLowerCase('vi').includes(keyword))
    })
  }, [items, filter, search])

  const filters: { key: HubFilter; label: string }[] = [
    { key: 'all', label: t('mentoring.hubFilterAll') },
    { key: 'active', label: t('mentoring.hubFilterActive') },
    { key: 'preparation', label: t('mentoring.hubFilterPreparation') },
    { key: 'negotiating', label: t('mentoring.hubFilterNegotiating') },
    { key: 'closed', label: t('mentoring.hubFilterClosed') },
  ]

  const statTiles = [
    {
      key: 'active',
      label: t('mentoring.hubStatActive'),
      value: counts.active,
      icon: <Briefcase className="h-4 w-4" />,
      iconClass: 'bg-primary-soft text-primary-solid',
      active: filter === 'active',
      onClick: () => setFilter((prev) => (prev === 'active' ? 'all' : 'active')),
    },
    {
      key: 'pendingLogs',
      label: t('mentoring.hubStatPendingLogs'),
      value: stats.pendingLogs,
      icon: <ClipboardList className="h-4 w-4" />,
      iconClass: 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300',
      active: false,
      onClick: () => setFilter('active'),
    },
    {
      key: 'unread',
      label: t('mentoring.hubStatUnread'),
      value: stats.unread,
      icon: <MessageSquare className="h-4 w-4" />,
      iconClass: 'bg-sky-50 text-sky-600 dark:bg-sky-950/40 dark:text-sky-300',
      active: false,
      onClick: () => setFilter('all'),
    },
  ]

  return (
    <div className="min-w-0 space-y-5">
      <MentorPageHeader scene="chat" title={t('mentoring.messagesTitle')} description={t('mentoring.hubDescription')} />

      {/* 1. Dải 3 thẻ KPI tương tác có icon phân màu */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {statTiles.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={s.onClick}
            className={cn(
              'flex min-w-0 items-center gap-3.5 rounded-2xl border bg-surface p-3.5 text-left shadow-2xs transition hover:border-primary-soft-border hover:shadow-xs sm:p-4',
              s.active ? 'border-primary-solid ring-1 ring-primary-solid/20' : 'border-border',
            )}
          >
            <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', s.iconClass)}>
              {s.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-xl font-bold leading-tight tabular-nums text-text">{s.value}</p>
              <p className="mt-0.5 truncate text-xs font-medium text-text-subtle">{s.label}</p>
            </div>
          </button>
        ))}
      </div>

      {/* 2. Khung chính: Toolbar bộ lọc + tìm kiếm & Lưới thẻ Không gian làm việc */}
      <div className="min-w-0 overflow-hidden rounded-3xl border border-border bg-surface/95 p-4 shadow-xs sm:p-5">
        {/* Toolbar 1 hàng trên desktop, xếp tầng trên mobile */}
        <div className="flex flex-col gap-3 border-b border-border pb-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Segmented Filter Pills */}
          <div
            className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-2xl bg-surface-2/80 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
          >
            {filters.map((f) => {
              const selected = filter === f.key
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setFilter(f.key)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all',
                    selected
                      ? 'bg-surface text-text shadow-xs ring-1 ring-slate-900/[0.06] dark:bg-white/10 dark:text-white'
                      : 'text-text-muted hover:text-text',
                  )}
                >
                  <span>{f.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 text-[10px] font-bold leading-4 tabular-nums',
                      selected
                        ? 'bg-primary-soft text-primary-solid'
                        : 'bg-surface-3 text-text-muted',
                    )}
                  >
                    {counts[f.key]}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Ô tìm kiếm có nút xóa nhanh */}
          <label className="flex h-10 w-full shrink-0 items-center gap-2 rounded-2xl border border-border bg-surface-2/50 px-3.5 transition focus-within:border-primary-solid focus-within:bg-surface lg:w-72">
            <Search className="h-4 w-4 shrink-0 text-text-subtle" />
            <input
              aria-label={t('mentoring.searchMessagesPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('mentoring.searchMessagesPlaceholder')}
              className="min-w-0 flex-1 border-0 bg-transparent text-xs text-text outline-none placeholder:text-text-subtle"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('common.close')}
                className="rounded-full p-0.5 text-text-subtle transition hover:bg-surface-3 hover:text-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        </div>

        {/* Danh sách các thẻ Không gian làm việc */}
        <div className="mt-4 min-w-0">
          {isLoading ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-56 animate-pulse rounded-3xl bg-surface-2" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              title={search ? t('mentoring.noConversationsFound') : t(`mentoring.hubEmptyTitle_${filter}`)}
              description={search ? t('mentoring.searchOtherName') : t(`mentoring.hubEmptyDesc_${filter}`)}
            />
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
              {visible.map((it) =>
                it.kind === 'task' ? (
                  <TaskCard
                    key={it.key}
                    task={it.task}
                    conversation={it.conversation}
                    myId={myId}
                    onOpen={() =>
                      navigate(
                        it.task.conversationId ?? it.conversation?.id
                          ? `/app/mentoring/chats/${it.task.conversationId ?? it.conversation?.id}`
                          : `/app/mentoring/tasks/${it.task.id}`,
                      )
                    }
                  />
                ) : (
                  <NegotiationCard
                    key={it.key}
                    conversation={it.conversation}
                    onOpen={() => navigate(`/app/mentoring/chats/${it.conversation.id}`)}
                  />
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function MentoringMessagesPage() {
  return (
    <MentoringTermsGate source="MENTORING_HOME">
      <MentoringMessagesContent />
    </MentoringTermsGate>
  )
}
