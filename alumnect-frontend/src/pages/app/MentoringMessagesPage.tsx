import { useMemo, useState } from 'react'
import { format, differenceInCalendarDays } from 'date-fns'
import { CalendarClock, ChevronRight, ClipboardList, Handshake, MessageSquare, Search } from 'lucide-react'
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

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-solid px-1.5 text-xs font-bold text-on-primary">
      {count}
    </span>
  )
}

function LastMessageLine({ conversation }: { conversation?: Conversation }) {
  const { t } = useTranslation()
  return (
    <div className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-xs text-text-subtle">
      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{conversation?.lastMessage || t('mentoring.hubNoMessages')}</span>
      {conversation?.lastMessageAt && (
        <span className="shrink-0 tabular-nums">{format(new Date(conversation.lastMessageAt), 'dd/MM · HH:mm')}</span>
      )}
      <UnreadBadge count={conversation?.unreadCount ?? 0} />
    </div>
  )
}

function TaskCard({ task, conversation, myId, onOpen }: { task: MentoringTask; conversation?: Conversation; myId: number; onOpen: () => void }) {
  const { t } = useTranslation()
  const isStudentMe = task.studentId === myId
  const partnerName = (isStudentMe ? task.mentorName : task.studentName) || ''
  const partnerAvatar = isStudentMe ? task.mentorAvatar : task.studentAvatar
  const closed = CLOSED_STATUSES.includes(task.status)
  const days = differenceInCalendarDays(new Date(task.deadline), new Date())
  const overdue = !closed && days < 0
  const progress = Math.min(100, Math.max(0, task.progressPercentage ?? 0))

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full flex-col rounded-3xl border border-border bg-surface p-4 text-left shadow-xs transition hover:border-primary-soft-border hover:shadow-sm sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="line-clamp-2 break-words font-display text-base font-bold text-text">{task.taskTitle}</p>
          <p className="mt-0.5 text-xs text-text-subtle">Task #{task.id}</p>
        </div>
        <MentoringTaskBadge status={task.status} className="shrink-0" />
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs text-text-muted">
        <Avatar src={partnerAvatar || undefined} name={partnerName || '?'} size={24} />
        <span className="min-w-0 truncate font-semibold text-text">{partnerName}</span>
        <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 font-semibold">
          {isStudentMe ? 'Mentor' : t('common.student')}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
          <div className={cn('h-full rounded-full', closed ? 'bg-text-subtle' : 'bg-primary-solid')} style={{ width: `${progress}%` }} />
        </div>
        <span className="text-xs font-bold tabular-nums text-text-muted">{progress}%</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold', overdue ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-text-muted')}>
          <CalendarClock className="h-3.5 w-3.5" />
          {format(new Date(task.deadline), 'dd/MM/yyyy')}
          {!closed && ` · ${overdue ? t('mentoring.workspaceOverdueDays', { count: Math.abs(days) }) : t('mentoring.workspaceDaysLeft', { count: days })}`}
        </span>
        {!closed && (task.pendingWorkLogs ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 font-semibold text-primary-solid">
            <ClipboardList className="h-3.5 w-3.5" />
            {t('mentoring.hubPendingLogs', { count: task.pendingWorkLogs })}
          </span>
        )}
      </div>

      <LastMessageLine conversation={conversation} />

      <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-solid">
        {t('mentoring.hubOpenWorkspace')}
        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  )
}

function NegotiationCard({ conversation, onOpen }: { conversation: Conversation; onOpen: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full flex-col rounded-3xl border border-dashed border-border bg-surface p-4 text-left transition hover:border-primary-soft-border hover:shadow-sm sm:p-5"
    >
      <div className="flex items-center gap-3">
        <Avatar src={conversation.recipientAvatar || undefined} name={conversation.recipientName} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-text">{conversation.recipientName}</p>
          <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-surface-3 px-2 py-0.5 text-xs font-semibold text-text-muted">
            <Handshake className="h-3 w-3" />
            {t('mentoring.hubNegotiating')}
          </span>
        </div>
      </div>
      <LastMessageLine conversation={conversation} />
      <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-solid">
        {t('mentoring.hubOpenNegotiation')}
        <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </span>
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
      return { kind: 'task', key: `task-${task.id}`, task, conversation, activityAt: Math.max(toTime(conversation?.lastMessageAt), toTime(task.updatedAt)) }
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
    { key: 'closed', label: t('mentoring.hubFilterClosed') },
    { key: 'negotiating', label: t('mentoring.hubFilterNegotiating') },
  ]

  return (
    <div className="space-y-5">
      <MentorPageHeader scene="chat" title={t('mentoring.messagesTitle')} description={t('mentoring.hubDescription')} />

      {/* Dải thống kê nhỏ: dữ liệu có sẵn từ danh sách Task và hội thoại */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: t('mentoring.hubStatActive'), value: counts.active },
          { label: t('mentoring.hubStatPendingLogs'), value: stats.pendingLogs },
          { label: t('mentoring.hubStatUnread'), value: stats.unread },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
            <p className="text-xl font-bold tabular-nums text-text">{s.value}</p>
            <p className="mt-0.5 text-xs text-text-subtle">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-border bg-surface p-4 shadow-xs sm:p-5">
        <label className="flex h-11 items-center gap-2 rounded-2xl border border-border bg-cream-100/50 px-3.5 dark:bg-bg">
          <Search className="h-4 w-4 shrink-0 text-text-subtle" />
          <input
            aria-label={t('mentoring.searchMessagesPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('mentoring.searchMessagesPlaceholder')}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-text-subtle"
          />
        </label>

        <div className="mt-3 flex gap-1 overflow-x-auto border-b border-border" role="tablist">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'relative flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-semibold transition',
                filter === f.key ? 'text-primary-solid' : 'text-text-muted hover:text-text',
              )}
            >
              {f.label}
              <span className="rounded-full bg-surface-3 px-1.5 text-[10px] font-bold leading-4 text-text-muted">{counts[f.key]}</span>
              {filter === f.key && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary-solid" />}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {isLoading ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-52 animate-pulse rounded-3xl bg-surface-2" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              title={search ? t('mentoring.noConversationsFound') : t(`mentoring.hubEmptyTitle_${filter}`)}
              description={search ? t('mentoring.searchOtherName') : t(`mentoring.hubEmptyDesc_${filter}`)}
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {visible.map((it) =>
                it.kind === 'task' ? (
                  <TaskCard
                    key={it.key}
                    task={it.task}
                    conversation={it.conversation}
                    myId={myId}
                    onOpen={() =>
                      navigate(it.task.conversationId ?? it.conversation?.id ? `/app/mentoring/chats/${it.task.conversationId ?? it.conversation?.id}` : `/app/mentoring/tasks/${it.task.id}`)
                    }
                  />
                ) : (
                  <NegotiationCard key={it.key} conversation={it.conversation} onOpen={() => navigate(`/app/mentoring/chats/${it.conversation.id}`)} />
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
