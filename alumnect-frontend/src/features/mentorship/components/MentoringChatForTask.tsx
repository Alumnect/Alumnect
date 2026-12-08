import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { mentoringWalletApi } from '../api/mentoringWalletApi'
import { MentorReviewModal } from './MentorReviewModal'
import { MentoringStatusStrip } from './MentoringUi'
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  CreditCard,
  Edit3,
  FileCheck,
  FileText,
  Handshake,
  History,
  Loader2,
  MessagesSquare,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  ThumbsUp,
} from 'lucide-react'
import { format } from 'date-fns'
import { Avatar, Button, Skeleton, toast, DialogFrame } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  MessageBubble,
  MessageInput,
  useMessages,
  useMarkAsRead,
  useSendMessage,
  useWebSocketChat,
  type Message,
  type SendMessagePayload,
} from '@/features/message'
import { useAuthStore } from '@/store/authStore'
import { MentoringDealBadge } from './MentoringDealBadge'
import { MentoringDealActionModal } from './MentoringDealActionModal'
import { MentoringDealFormModal } from './MentoringDealFormModal'
import { MentoringTaskPaymentModal } from './MentoringTaskPaymentModal'
import { MentoringTaskDetailModal } from './MentoringTaskDetailModal'
import { MentoringDiscordTicketEmbed } from './MentoringDiscordTicketEmbed'
import { MentoringAdjustmentTicketEmbed } from './MentoringAdjustmentTicketEmbed'
import { parseAdjustmentMessage } from '../model/mentoringAdjustmentTypes'
import { MentoringTicketDetailModal, type MentoringTicketData } from './MentoringTicketDetailModal'
import { MentoringTaskResolutionBanner } from './MentoringTaskResolutionBanner'
import { MentoringTaskWorkspacePanel, type MentoringWorkspaceTab } from './MentoringTaskWorkspacePanel'
import { MentoringDeadlineExtensionModal } from './MentoringDeadlineExtensionModal'
import { MentoringTaskAmendmentModal } from './MentoringTaskAmendmentModal'
import { MentoringSettlementProposalModal } from './MentoringSettlementProposalModal'
import { MentoringSubmitSettlementTicketModal } from './MentoringSubmitSettlementTicketModal'
import { MentoringCreateDisputeModal } from './MentoringCreateDisputeModal'
import { MentoringAddEvidenceModal } from './MentoringAddEvidenceModal'
import { MentoringTaskReportModal } from './MentoringTaskReportModal'
import { MentoringTaskCompletionModal } from './MentoringTaskCompletionModal'
import { MentoringTaskReviewModal } from './MentoringTaskReviewModal'
import { MentoringTicketDiscussionModal } from './MentoringTicketDiscussionModal'
import { useTaskDetail } from '../hooks/useMentoringTasks'
import { useMentoringConversation } from '../hooks/useMentoringConversation'
import { useConfirmDeal, useProposeDeal, useRejectDeal, useRequestAdjustment } from '../hooks/useMentoringDeals'
import { CalendarClock, Scale, Send, Paperclip } from 'lucide-react'
import type { MentoringDeal, MentoringDealSnapshot } from '../model/mentoringDealTypes'
import {
  MENTORING_PARTICIPATION_LABELS,
  MENTORING_REQUEST_FLOW_STATUS_LABELS,
  MENTORING_RESPONSE_STATUS_LABELS,
  MENTORING_TASK_STATUS_LABELS,
  MENTORING_TASK_TYPE_LABELS,
  MENTORING_WORKING_MODE_LABELS,
  formatVnd,
} from '../model/mentoringFlowLabels'

interface MentoringChatForTaskProps {
  /** ID Chat for Task (Conversation MENTORING của Request + Student + Mentor) */
  conversationId: number
  onBack?: () => void
}

/** Một phần tử trên dòng thời gian Chat for Task: tin nhắn hoặc một phiên bản Deal Ticket */
type TimelineItem =
  | { kind: 'message'; at: number; message: Message }
  | { kind: 'ticket'; at: number; snapshot: MentoringDealSnapshot }

const PAYMENT_STATUS_KEY_MAP: Record<string, string> = {
  PENDING: 'mentoring.paymentStatusPending',
  FAILED: 'mentoring.paymentStatusFailed',
  EXPIRED: 'mentoring.paymentStatusExpired',
  CANCELLED: 'mentoring.paymentStatusCancelled',
  PAID: 'mentoring.paymentStatusPaid',
}

/**
 * Chat for Task của một Mentoring Request (UC103 → UC104 → UC105).
 * - Mỗi cuộc hội thoại thuộc duy nhất bộ Request + Student + Mentor; ngữ cảnh lấy từ backend.
 * - Deal Ticket được hiển thị inline theo từng phiên bản (dữ liệu snapshot trong DB, không phân tích nội dung tin nhắn).
 * - Mentor: "Chấp nhận Deal theo Request" hoặc "Deal lại / Tạo Deal Ticket".
 * - Học viên: "Xác nhận & thanh toán", "Yêu cầu điều chỉnh", "Từ chối" trên phiên bản mới nhất.
 * - Sau thanh toán thành công, cuộc hội thoại tiếp tục được dùng cho Task ("Xem Task").
 * Mọi quyền thao tác (canConfirm, canPay, canCreateDealTicket, readOnly...) do backend tính và kiểm tra lại.
 */
export function MentoringChatForTask({ conversationId, onBack }: MentoringChatForTaskProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const currentUserId = Number(useAuthStore((state) => state.user?.id)) || 0

  const { data: ctx, isLoading, error, refetch } = useMentoringConversation(conversationId)
  const deal: MentoringDeal | null = ctx?.deal?.deal ?? null
  const snapshots = useMemo(() => ctx?.deal?.snapshots ?? [], [ctx?.deal?.snapshots])
  const isMentor = ctx?.myRole === 'MENTOR'
  const isStudent = ctx?.myRole === 'STUDENT'
  const isGroupMember = ctx?.myRole === 'GROUP_MEMBER'
  const groupParticipants = ctx?.participants ?? []
  const isGroupChat = Boolean(ctx?.groupId) && groupParticipants.length > 2
  const partnerId = isMentor ? ctx?.studentId : ctx?.mentorUserId
  const partnerName = (isMentor ? ctx?.studentName : ctx?.mentorName) || (isMentor ? t('common.student') : 'Mentor')
  const partnerAvatar = isMentor ? ctx?.studentAvatar : ctx?.mentorAvatar
  const { mutate: markConversationAsRead } = useMarkAsRead()

  useEffect(() => {
    markConversationAsRead(conversationId)
  }, [conversationId, markConversationAsRead])

  // Trạng thái các modal / dialog
  const [isRequestPanelOpen, setIsRequestPanelOpen] = useState(false)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isAcceptByRequestOpen, setIsAcceptByRequestOpen] = useState(false)
  const [isPaymentOpen, setIsPaymentOpen] = useState(false)
  const [paymentDeal, setPaymentDeal] = useState<MentoringDeal | null>(null)
  const [topUpAmendment, setTopUpAmendment] = useState<{ id: number; version?: number; additionalAmount?: number } | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  // Mentoring Workspace: tab panel phải; mobile (<lg) chỉ ẩn bằng CSS để giữ realtime & vị trí cuộn chat
  const [workspaceTab, setWorkspaceTab] = useState<MentoringWorkspaceTab>('overview')
  // Mobile: mặc định mở Tổng quan; chat chỉ ẩn bằng CSS
  const [mobileChatVisible, setMobileChatVisible] = useState(false)
  const resolutionAnchorRef = useRef<HTMLDivElement | null>(null)
  const [isTaskOpen, setIsTaskOpen] = useState(false)
  const [rejectTarget, setRejectTarget] = useState<number | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [adjustTarget, setAdjustTarget] = useState<number | null>(null)
  const [adjustNote, setAdjustNote] = useState('')
  const [ticketModal, setTicketModal] = useState<{ ticket: MentoringTicketData; version: number } | null>(null)

  // UC109: Xử lý gia hạn deadline, điều chỉnh task, thỏa thuận dừng task
  const [isExtensionModalOpen, setIsExtensionModalOpen] = useState(false)
  const [isAmendmentModalOpen, setIsAmendmentModalOpen] = useState(false)
  const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false)
  const [isTaskActionMenuOpen, setIsTaskActionMenuOpen] = useState(false)
  const [isDesktopChatOpen, setIsDesktopChatOpen] = useState(true)
  const taskActionMenuRef = useRef<HTMLDivElement | null>(null)

  // UC110: Nộp & Nghiệm thu hoàn thành Task
  const [isSubmitCompletionOpen, setIsSubmitCompletionOpen] = useState(false)
  const [isReviewCompletionOpen, setIsReviewCompletionOpen] = useState(false)

  // UC111: Gửi Settlement Ticket đã thỏa thuận lên Admin
  const [isSubmitSettlementTicketOpen, setIsSubmitSettlementTicketOpen] = useState(false)

  // UC112: Mở Dispute Ticket khiếu nại tranh chấp
  const [isCreateDisputeOpen, setIsCreateDisputeOpen] = useState(false)

  // UC113: Bổ sung bằng chứng tranh chấp
  const [isAddEvidenceOpen, setIsAddEvidenceOpen] = useState(false)

  // UC114: Báo cáo kết quả Task & Tài chính
  const [isTaskReportOpen, setIsTaskReportOpen] = useState(false)

  // UC119: Trao đổi & Hòa giải trong Ticket tranh chấp
  const [isTicketDiscussionOpen, setIsTicketDiscussionOpen] = useState(false)

  const { data: taskDetail, refetch: refetchTask } = useTaskDetail(ctx?.taskId ?? undefined)
  // Task đã kết thúc: ẩn mọi thao tác Task và nhắn tin, chỉ còn xem lịch sử trao đổi
  const currentTaskStatus = taskDetail?.overview?.status || ctx?.taskStatus
  const isTaskFinished =
    Boolean(ctx?.taskId) && ['COMPLETED', 'CANCELLED', 'RESOLVED'].includes(currentTaskStatus || '')
  const isTaskOverdue = Boolean(taskDetail?.overview?.overdue)

  // Học viên đánh giá Mentor sau khi Task hoàn thành (mỗi Task một lần)
  const canReviewMentor = ctx?.myRole === 'STUDENT' && currentTaskStatus === 'COMPLETED' && Boolean(ctx?.taskId)
  const [isReviewOpen, setIsReviewOpen] = useState(false)
  const { data: myReview, refetch: refetchReview } = useQuery({
    queryKey: ['mentor-review', 'task', ctx?.taskId],
    queryFn: () => mentoringWalletApi.getTaskReview(ctx!.taskId!),
    enabled: canReviewMentor,
  })
  const submitReview = useMutation({
    mutationFn: (payload: { rating: number; comment: string }) =>
      mentoringWalletApi.submitReview({ taskId: ctx!.taskId!, rating: payload.rating, comment: payload.comment || undefined }),
    onSuccess: () => {
      toast.success(t('mentoring.thankYouForReviewingMentor'))
      setIsReviewOpen(false)
      refetchReview()
    },
    onError: (err: Error) => toast.error(err.message || t('mentoring.cannotSendReview')),
  })

  const proposeMutation = useProposeDeal()
  const confirmMutation = useConfirmDeal()
  const rejectMutation = useRejectDeal()
  const adjustMutation = useRequestAdjustment()
  const sendMessageMutation = useSendMessage()


  // Đóng menu thao tác Task khi bấm ra ngoài
  useEffect(() => {
    if (!isTaskActionMenuOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (taskActionMenuRef.current && !taskActionMenuRef.current.contains(e.target as Node)) setIsTaskActionMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isTaskActionMenuOpen])

  // Tin nhắn hệ thống realtime báo hiệu trạng thái nghiệp vụ thay đổi → tải lại ngữ cảnh từ backend
  useWebSocketChat((newMsg) => {
    if (newMsg.conversationId === conversationId) {
      markConversationAsRead(conversationId)
      refetch()
      refetchTask()
    }
  })

  // ---------------- Tin nhắn & dòng thời gian ----------------
  const {
    data: messagesData,
    isLoading: isLoadingMessages,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useMessages(conversationId)

  const messages = useMemo(() => {
    if (!messagesData?.pages) return []
    return [...messagesData.pages.flatMap((page) => page.content || [])].reverse()
  }, [messagesData])

  // Hiển thị tin nhắn trò chuyện và thông báo sự kiện hệ thống (kết quả nghiệm thu, ticket task, thanh toán...)
  // Ẩn thông báo phát hành Deal Ticket vì đã có thẻ MentoringDiscordTicketEmbed hiển thị từ snapshots
  const visibleMessages = useMemo(
    () =>
      messages.filter((message) => {
        if (message.type !== 'SYSTEM') return true
        if (parseAdjustmentMessage(message.content)) return true
        const isDealIssuance = Boolean(
          message.content && /đã gửi Deal Ticket phiên bản \d+/i.test(message.content)
        )
        if (isDealIssuance) return false
        // Workspace: tin SYSTEM thuần văn bản chuyển sang tab "Hoạt động", chat chỉ còn tin người dùng + ticket nhúng
        return !ctx?.taskId
      }),
    [messages, ctx?.taskId]
  )

  // Tin SYSTEM thuần văn bản (không phải adjustment ticket / thông báo phát hành Deal) → tab "Hoạt động", mới nhất trước
  const activityMessages = useMemo(
    () =>
      messages
        .filter(
          (m) =>
            m.type === 'SYSTEM' &&
            !parseAdjustmentMessage(m.content) &&
            !(m.content && /đã gửi Deal Ticket phiên bản \d+/i.test(m.content))
        )
        .reverse(),
    [messages]
  )

  const fullTimeline = useMemo<TimelineItem[]>(() => {
    const oldestLoaded = messages.length > 0 ? new Date(messages[0].createdAt).getTime() : 0
    const items: TimelineItem[] = visibleMessages.map((m) => ({
      kind: 'message',
      at: new Date(m.createdAt).getTime(),
      message: m,
    }))
    snapshots.forEach((s) => {
      const at = new Date(s.createdAt).getTime()
      // Khi còn trang tin nhắn cũ chưa tải, chỉ hiển thị các phiên bản nằm trong khoảng thời gian đã tải
      if (!hasNextPage || at >= oldestLoaded) items.push({ kind: 'ticket', at, snapshot: s })
    })
    return items.sort((a, b) => a.at - b.at || (a.kind === 'ticket' ? -1 : 1))
  }, [messages, visibleMessages, snapshots, hasNextPage])

  // Workspace (có Task): thẻ Deal Ticket / Adjustment ticket chuyển sang tab "Yêu cầu"; chat chỉ còn tin nhắn người với người
  const isTicketItem = (it: TimelineItem) =>
    it.kind === 'ticket' || (it.kind === 'message' && Boolean(parseAdjustmentMessage(it.message.content)))
  const timeline = useMemo(
    () => (ctx?.taskId ? fullTimeline.filter((it) => !isTicketItem(it)) : fullTimeline),
    [fullTimeline, ctx?.taskId]
  )

  // ---------------- Cuộn danh sách ----------------
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const isInitialLoadRef = useRef(true)
  const prevScrollHeightRef = useRef(0)
  const isFetchingOlderRef = useRef(false)

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el) return
    if (el.scrollTop < 60 && hasNextPage && !isFetchingNextPage) {
      prevScrollHeightRef.current = el.scrollHeight
      isFetchingOlderRef.current = true
      fetchNextPage()
    }
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el || timeline.length === 0) return
    if (isInitialLoadRef.current) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
      })
      isInitialLoadRef.current = false
    } else if (isFetchingOlderRef.current) {
      el.scrollTop = el.scrollHeight - prevScrollHeightRef.current
      isFetchingOlderRef.current = false
    } else if (el.scrollHeight - el.scrollTop - el.clientHeight < 280) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }
  }, [timeline])

  useEffect(() => {
    isInitialLoadRef.current = true
  }, [conversationId])

  // ---------------- Hành động ----------------
  const handleSendMessage = async (content: string, attachments: NonNullable<SendMessagePayload['attachments']>) => {
    try {
      await sendMessageMutation.mutateAsync({ conversationId, recipientId: partnerId, content, attachments })
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('mentoring.cannotSendMessage'))
      refetch()
    }
  }

  const handleAcceptByRequest = async () => {
    try {
      const created = await proposeMutation.mutateAsync({ conversationId, proposalSource: 'REQUEST_ACCEPTANCE' })
      toast.success(t('mentoring.dealTicketSentByRequest', { version: created.version }))
      setIsAcceptByRequestOpen(false)
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('mentoring.cannotAcceptDealByRequest'))
    }
  }

  // Bước 1: xác nhận đúng phiên bản; Bước 2: mở thanh toán (Task chỉ tạo sau khi thanh toán thành công)
  const handleConfirmAndPay = async (version: number) => {
    if (!deal) return
    try {
      const updated = await confirmMutation.mutateAsync({ dealId: deal.id, version })
      if (updated.status === 'DEAL_CONFIRMED') {
        toast.success(t('mentoring.dealLockedProceedPayment'))
        setPaymentDeal(updated)
        setIsPaymentOpen(true)
      } else {
        toast.success(t('mentoring.dealConfirmedWaitingOther'))
      }
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('mentoring.dealConfirmError'))
    }
  }

  const handleReject = async () => {
    if (!deal || rejectTarget === null) return
    try {
      await rejectMutation.mutateAsync({
        dealId: deal.id,
        version: rejectTarget,
        reason: rejectReason.trim() || undefined,
      })
      toast.success(t('mentoring.dealTicketRejected'))
      setRejectTarget(null)
      setRejectReason('')
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('mentoring.dealTicketRejectError'))
    }
  }

  const handleRequestAdjustment = async () => {
    if (!deal || adjustTarget === null) return
    try {
      await adjustMutation.mutateAsync({
        dealId: deal.id,
        version: adjustTarget,
        note: adjustNote.trim() || undefined,
      })
      toast.success(t('mentoring.adjustmentRequestedSuccess'))
      setAdjustTarget(null)
      setAdjustNote('')
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('mentoring.adjustmentRequestError'))
    }
  }

  const openPayment = () => {
    if (!deal) return
    setTopUpAmendment(null)
    setPaymentDeal(deal)
    setIsPaymentOpen(true)
  }

  // Thanh toán bổ sung cho Ticket điều chỉnh đã được chấp nhận (không phải thanh toán Deal ban đầu)
  const openTopUpPayment = () => {
    const amendment = taskDetail?.activeAmendment
    if (!deal || !amendment || amendment.status !== 'AWAITING_TOPUP') return
    setTopUpAmendment({ id: amendment.id, version: amendment.version, additionalAmount: amendment.additionalAmount })
    setPaymentDeal(deal)
    setIsPaymentOpen(true)
  }

  // ---------------- Dựng dữ liệu Ticket cho từng phiên bản ----------------
  const buildTicket = (s: MentoringDealSnapshot): MentoringTicketData => {
    let status: MentoringTicketData['status'] = 'PENDING'
    if (deal && s.version < deal.version) status = 'SUPERSEDED'
    else if (deal?.status === 'DEAL_CONFIRMED') status = 'CONFIRMED'
    else if (deal?.status === 'REJECTED' || deal?.status === 'CANCELLED') status = 'REJECTED'
    else if (deal?.status === 'SUPERSEDED') status = 'ADJUSTMENT'

    const handlerName =
      status === 'CONFIRMED'
        ? ctx?.studentName
        : status === 'REJECTED'
          ? deal?.status === 'CANCELLED'
            ? t('mentoring.dealFlowClosed')
            : deal?.updatedByName || ctx?.studentName
          : undefined

    return {
      ticketType: 'DEAL',
      ticketCode: `#DL-${String(deal?.id ?? s.dealId).padStart(3, '0')}`,
      version: s.version,
      dealId: deal?.id ?? s.dealId,
      senderId: s.modifiedByUserId,
      senderName: s.modifiedByName || ctx?.mentorName || 'Mentor',
      senderAvatar: s.modifiedByAvatar ?? ctx?.mentorAvatar,
      senderRole: 'Mentor',
      status,
      handlerName,
      handledAt: (status === 'CONFIRMED' ? deal?.lockedAt : deal?.updatedAt) || undefined,
      taskScope: s.taskScope,
      expectedResult: s.expectedResult,
      agreedPrice: Number(s.agreedPrice),
      deadline: s.deadline,
      workingMode: s.workingMode,
      participationType: s.participationType,
      taskType: s.taskType,
      proposalSource: s.proposalSource,
      changeNote: s.changeNote,
      createdAt: s.createdAt,
      isPaid: deal?.isPaid,
      isMentor,
    }
  }

  const buildAdjustmentTicket = (
    message: Message,
    adj: { senderName: string; version: number; note: string },
    snapshot?: MentoringDealSnapshot
  ): MentoringTicketData => {
    const isSuperseded = Boolean(deal && deal.version > adj.version)
    const status: MentoringTicketData['status'] = isSuperseded ? 'SUPERSEDED' : 'ADJUSTMENT'

    return {
      ticketType: 'ADJUSTMENT',
      ticketCode: `#ADJ-${String(deal?.id ?? snapshot?.dealId ?? 0).padStart(3, '0')}`,
      version: adj.version,
      dealId: deal?.id ?? snapshot?.dealId ?? 0,
      senderId: message.senderId,
      senderName: message.senderName || adj.senderName,
      senderAvatar: message.senderAvatar,
      senderRole: 'Học viên',
      status,
      adjustmentNote: adj.note,
      taskScope: snapshot?.taskScope ?? deal?.taskScope,
      expectedResult: snapshot?.expectedResult ?? deal?.expectedResult,
      agreedPrice: Number(snapshot?.agreedPrice ?? deal?.agreedPrice ?? 0),
      deadline: snapshot?.deadline ?? deal?.deadline,
      workingMode: snapshot?.workingMode ?? deal?.workingMode,
      participationType: snapshot?.participationType ?? deal?.participationType,
      taskType: snapshot?.taskType ?? deal?.taskType,
      proposalSource: snapshot?.proposalSource ?? deal?.proposalSource,
      createdAt: message.createdAt,
      isPaid: deal?.isPaid,
      isMentor,
    }
  }

  /** Hành động hợp lệ trên một phiên bản (chỉ phiên bản mới nhất mới có hành động) */
  const actionsFor = (version: number) => {
    const isLatest = Boolean(deal && version === deal.version)
    const studentPending = isLatest && isStudent && Boolean(deal?.canConfirm)
    const mentorCanReissue =
      isLatest && isMentor && Boolean(ctx?.canCreateDealTicket) && (deal?.status === 'SUPERSEDED' || deal?.status === 'REJECTED')
    return {
      canAct: studentPending,
      onConfirm: studentPending ? () => handleConfirmAndPay(version) : undefined,
      onReject: isLatest && deal?.canReject ? () => setRejectTarget(version) : undefined,
      onRevert: studentPending && deal?.canRequestAdjustment
        ? () => setAdjustTarget(version)
        : mentorCanReissue
          ? () => setIsFormOpen(true)
          : undefined,
      onPay: isLatest && deal?.canPay ? openPayment : undefined,
    }
  }

  // ---------------- Render ----------------
  if (isLoading) {
    return (
      <div className="space-y-3 rounded-3xl border border-border bg-surface p-6 dark:bg-bg">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error || !ctx) {
    return (
      <div className="rounded-3xl border border-danger-border bg-danger-soft p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-8 w-8 text-danger" />
        <p className="text-sm font-bold text-danger">
          {error?.message || t('mentoring.cannotLoadChat')}
        </p>
        {onBack && (
          <Button variant="secondary" size="sm" onClick={onBack}>
            {t('common.back')}
          </Button>
        )}
      </div>
    )
  }

  const requestPrice = ctx.budgetMax ?? ctx.budgetMin
  const isDealLockedUnpaid = deal?.status === 'DEAL_CONFIRMED' && !deal?.isPaid
  const lastPaymentStatus = ctx.latestPayment?.paymentStatus

  const permissions = taskDetail?.permissions
  const activeAmendment = taskDetail?.activeAmendment
  const isTaskActive = Boolean(ctx.taskId) && !isTaskFinished && (isMentor || isStudent)

  // Một thao tác chính duy nhất theo ngữ cảnh, để người dùng luôn biết bước tiếp theo
  type PrimaryAction = { label: string; icon: React.ReactNode; onClick: () => void }
  let primaryAction: PrimaryAction | null = null
  if (isTaskFinished) {
    // Đã đánh giá trực tiếp trước khi nghiệm thu hoàn thành, không hiển thị lại nút đánh giá sau nghiệm thu
    primaryAction = null
  } else if (isStudent && isDealLockedUnpaid && deal?.canPay) {
    primaryAction = {
      label: lastPaymentStatus && lastPaymentStatus !== 'PENDING' ? t('mentoring.payAgainAction') : t('mentoring.payAction'),
      icon: <CreditCard className="h-3.5 w-3.5" />,
      onClick: openPayment,
    }
  } else if (isStudent && activeAmendment?.status === 'AWAITING_TOPUP' && activeAmendment.canTopUp) {
    primaryAction = { label: t('mentoring.topUpPaymentAction'), icon: <CreditCard className="h-3.5 w-3.5" />, onClick: openTopUpPayment }
  } else if (permissions?.canConfirmCompletion && taskDetail?.latestCompletion) {
    primaryAction = { label: t('mentoring.reviewCompletionAction'), icon: <CheckCircle2 className="h-3.5 w-3.5" />, onClick: () => setIsReviewCompletionOpen(true) }
  } else if (permissions?.canSubmitCompletion) {
    primaryAction = { label: t('mentoring.submitCompletionAction'), icon: <FileCheck className="h-3.5 w-3.5" />, onClick: () => setIsSubmitCompletionOpen(true) }
  }

  type ActionItem = { label: string; hint?: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }
  const viewItems: ActionItem[] = []
  if (ctx.taskId) viewItems.push({ label: t('mentoring.viewTaskAction'), hint: t('mentoring.viewTaskHint'), icon: <ClipboardCheck />, onClick: () => setIsTaskOpen(true) })
  if (deal) viewItems.push({ label: t('mentoring.dealVersionHistoryAction'), icon: <History />, onClick: () => setIsHistoryOpen(true) })
  // "Chi tiết yêu cầu" đã có sẵn trên dải thông tin yêu cầu, không lặp lại trong menu
  const openRequestDetail = () =>
    navigate(isMentor ? `/app/mentoring/incoming-requests/${ctx.requestId}` : `/app/mentoring/requests/${ctx.requestId}`)
  if (ctx.taskId && (isMentor || isStudent)) viewItems.push({ label: t('mentoring.taskFinancialReportAction'), icon: <FileText />, onClick: () => setIsTaskReportOpen(true) })

  const proposalItems: ActionItem[] = []
  if (isTaskActive && isMentor && permissions?.canRequestExtension && taskDetail?.activeExtension?.status !== 'PENDING') {
    proposalItems.push({ label: t('mentoring.extendDeadlineAction'), hint: t('mentoring.extendDeadlineHint'), icon: <CalendarClock />, onClick: () => setIsExtensionModalOpen(true) })
  }
  if (isTaskActive && isMentor && permissions?.canRequestAmendment) {
    proposalItems.push({ label: t('mentoring.adjustAndIncreaseAction'), hint: t('mentoring.adjustAndIncreaseHint'), icon: <Edit3 />, onClick: () => setIsAmendmentModalOpen(true) })
  }
  if (isTaskActive && permissions?.canProposeSettlement) {
    proposalItems.push({ label: t('mentoring.settleAndSplitAction'), hint: t('mentoring.settleAndSplitHint'), icon: <Scale />, onClick: () => setIsSettlementModalOpen(true) })
  }

  const supportItems: ActionItem[] = []
  if (isTaskActive && permissions?.canSubmitSettlementTicket) {
    supportItems.push({ label: t('mentoring.submitAgreementToAdminAction'), icon: <Send />, onClick: () => setIsSubmitSettlementTicketOpen(true) })
  }
  if (taskDetail?.activeTicket) {
    supportItems.push({ label: t('mentoring.discussWithAdminAction'), icon: <MessagesSquare />, onClick: () => setIsTicketDiscussionOpen(true) })
    supportItems.push({ label: t('mentoring.disputeEvidenceAction'), icon: <Paperclip />, onClick: () => setIsAddEvidenceOpen(true) })
  }
  if (isTaskActive && permissions?.canCreateDisputeTicket) {
    supportItems.push({ label: t('mentoring.openDisputeAction'), hint: t('mentoring.openDisputeHint'), icon: <AlertTriangle />, onClick: () => setIsCreateDisputeOpen(true), danger: true })
  }

  // Tiến trình thỏa thuận cho cột "Thỏa thuận": mỗi bước tính từ trạng thái thật của deal/task
  const isDealConfirmed = deal?.status === 'DEAL_CONFIRMED'
  const flowSteps = [
    { key: 'chat', label: t('mentoring.flowStepChat', 'Trao đổi'), done: Boolean(deal), current: !deal },
    {
      key: 'proposal',
      label: t('mentoring.flowStepProposal', 'Đề xuất & xác nhận'),
      done: Boolean(isDealConfirmed || deal?.isPaid || ctx.taskId),
      current: Boolean(deal && !isDealConfirmed && !deal.isPaid && !ctx.taskId),
    },
    { key: 'payment', label: t('mentoring.flowStepPayment', 'Thanh toán'), done: Boolean(deal?.isPaid || ctx.taskId), current: isDealLockedUnpaid },
    { key: 'work', label: t('mentoring.flowStepWork', 'Thực hiện'), done: isTaskFinished, current: Boolean(ctx.taskId) && !isTaskFinished },
    { key: 'done', label: t('mentoring.flowStepDone', 'Hoàn tất'), done: isTaskFinished, current: false },
  ]
  const latestActions = deal ? actionsFor(deal.version) : null
  const studentMustAnswer = Boolean(isStudent && latestActions?.canAct)
  const mentorCanPropose = isMentor && !ctx.taskId && Boolean(ctx.canCreateDealTicket) && ctx.canSendMessage

  // Gộp cụm tin liên tiếp của cùng một người (cách nhau dưới 5 phút) để avatar và giờ chỉ hiện một lần
  const isPlainMessage = (it?: TimelineItem): it is Extract<TimelineItem, { kind: 'message' }> =>
    it?.kind === 'message' && !parseAdjustmentMessage(it.message.content)
  const joins = (a?: TimelineItem, b?: TimelineItem) =>
    isPlainMessage(a) && isPlainMessage(b) && a.message.senderId === b.message.senderId && Math.abs(a.at - b.at) < 5 * 60 * 1000
  const bubblePosition = (index: number) => {
    const withPrev = joins(timeline[index - 1], timeline[index])
    const withNext = joins(timeline[index], timeline[index + 1])
    return withPrev && withNext ? 'middle' : withPrev ? 'last' : withNext ? 'first' : 'single'
  }

  // Render thẻ ticket nhúng (Deal Ticket snapshot hoặc Adjustment ticket); dùng cho chat (giai đoạn thương lượng) và tab "Yêu cầu"
  const renderTicketItem = (item: TimelineItem): ReactNode => {
    if (item.kind === 'message') {
      const adj = parseAdjustmentMessage(item.message.content)
      if (!adj) return null
      const targetSnapshot = snapshots.find((s) => s.version === adj.version)
      const adjTicket = buildAdjustmentTicket(item.message, adj, targetSnapshot)
      const isLatest = Boolean(deal && adj.version === deal.version)
      return (
        <MentoringAdjustmentTicketEmbed
          key={`adj-m-${item.message.id}`}
          ticket={adjTicket}
          isMe={item.message.senderId === currentUserId}
          isMentor={isMentor}
          canCreateDealTicket={Boolean(ctx?.canCreateDealTicket)}
          isLatestSuperseded={isLatest}
          onReissue={() => setIsFormOpen(true)}
          onViewDetail={() => setTicketModal({ ticket: adjTicket, version: adj.version })}
        />
      )
    }
    const ticket = buildTicket(item.snapshot)
    const actions = actionsFor(item.snapshot.version)
    return (
      <MentoringDiscordTicketEmbed
        key={`t-${item.snapshot.id}`}
        ticket={ticket}
        isMe={ticket.senderId === currentUserId}
        isRecipient={isStudent}
        canAct={actions.canAct}
        onConfirm={actions.onConfirm}
        onReject={actions.onReject}
        onRevert={actions.onRevert}
        onPay={actions.onPay}
        onViewDetail={() => setTicketModal({ ticket, version: item.snapshot.version })}
        isConfirming={confirmMutation.isPending}
        isRejecting={rejectMutation.isPending}
      />
    )
  }

  // Lịch sử thỏa thuận & yêu cầu (mới nhất trước) cho tab "Yêu cầu"
  const ticketHistoryItems = fullTimeline.filter(isTicketItem).slice().reverse()

  const actionGroups = [
    { title: t('mentoring.viewCategory'), items: viewItems },
    { title: t('mentoring.proposalsCategory'), items: proposalItems },
    { title: t('mentoring.supportCategory'), items: supportItems },
  ].filter((g) => g.items.length > 0)

  // Cuộn tới khu vực ticket/banner xử lý trong luồng chat (mobile: quay về tab Chat trước)
  const scrollToTicket = () => {
    setMobileChatVisible(true)
    setTimeout(() => resolutionAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  const workspaceMobileTabs: { key: 'chat' | MentoringWorkspaceTab; label: string }[] = [
    { key: 'overview', label: t('mentoring.workspaceTabOverview') },
    { key: 'worklogs', label: t('mentoring.workspaceTabWorkLogs') },
    { key: 'docs', label: t('mentoring.workspaceTabDocs') },
    { key: 'requests', label: t('mentoring.workspaceTabRequests') },
    { key: 'activity', label: t('mentoring.workspaceTabActivity') },
    { key: 'meetings', label: t('mentoring.workspaceTabMeetings') },
    { key: 'chat', label: t('mentoring.workspaceTabChat') },
  ]

  const renderActionsDropdown = (extraClassName?: string) =>
    actionGroups.length > 0 ? (
      <div className={cn('relative', extraClassName)} ref={taskActionMenuRef}>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsTaskActionMenuOpen((v) => !v)}
          leftIcon={<MoreHorizontal className="h-4 w-4" />}
          aria-expanded={isTaskActionMenuOpen}
          className="h-8 rounded-xl border-slate-200/80 bg-white/80 text-xs shadow-xs backdrop-blur-md hover:bg-white dark:border-white/10 dark:bg-white/5"
        >
          {t('mentoring.actionsDropdownBtn')}
        </Button>
        {isTaskActionMenuOpen && (
          <div className="absolute right-0 top-full z-50 mt-2 max-h-[min(520px,calc(100vh-200px))] w-72 overflow-y-auto rounded-2xl border border-white/80 bg-white/95 p-1.5 shadow-[0_20px_50px_rgba(15,23,42,0.16)] ring-1 ring-slate-900/[0.06] backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/95">
            {actionGroups.map((group) => (
              <div key={group.title} className="py-1">
                <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wider text-text-subtle">{group.title}</p>
                {group.items.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setIsTaskActionMenuOpen(false)
                      item.onClick()
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.06] ${item.danger ? 'text-coral-600 dark:text-coral-300' : 'text-plum-800 dark:text-text'}`}
                  >
                    <span className={`mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${item.danger ? 'text-coral-600' : 'text-brand-600'}`}>{item.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold">{item.label}</span>
                      {item.hint && <span className="block text-xs font-normal text-text-subtle">{item.hint}</span>}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    ) : null

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row lg:gap-4">
    {ctx.taskId && (
      <div className="flex shrink-0 gap-1 overflow-x-auto rounded-2xl border border-white/75 bg-white/75 p-1 max-lg:mr-[7.5rem] shadow-xs backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/70 lg:hidden" role="tablist">
        {workspaceMobileTabs.map((tab) => {
          const selected = tab.key === 'chat' ? mobileChatVisible : !mobileChatVisible && workspaceTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                if (tab.key === 'chat') setMobileChatVisible(true)
                else {
                  setWorkspaceTab(tab.key)
                  setMobileChatVisible(false)
                }
              }}
              className={cn(
                'shrink-0 flex-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition',
                selected ? 'bg-primary-solid text-on-primary shadow-xs' : 'text-text-muted hover:bg-surface-2',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    )}
    <div
      className={cn(
        'flex min-w-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-white/75 bg-white/75 shadow-[0_12px_40px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.05] backdrop-blur-2xl dark:border-white/10 dark:bg-slate-900/70 dark:ring-white/[0.06]',
        ctx.taskId && 'min-h-0 lg:order-2 lg:w-[370px] lg:flex-none xl:w-[400px]',
        ctx.taskId && !mobileChatVisible && 'max-lg:hidden',
        ctx.taskId && !isDesktopChatOpen && 'lg:hidden',
      )}
    >
      {/* Header Chat: siêu gọn 1 dòng khi ở chế độ Workspace */}
      <div className="relative z-20 flex items-center justify-between gap-2.5 border-b border-slate-200/60 bg-white/60 px-4 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/60 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {!ctx.taskId && onBack && (
            <button
              type="button"
              onClick={onBack}
              title={t('common.back')}
              aria-label={t('common.back')}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-text-muted shadow-xs backdrop-blur-md transition hover:bg-white hover:text-text dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <Avatar src={partnerAvatar || undefined} name={partnerName} size={36} className="ring-2 ring-brand-500/20" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate font-display text-sm font-bold text-text">{partnerName}</h2>
              <span className="shrink-0 rounded-full bg-slate-900/[0.05] px-2 py-0.5 text-[11px] font-semibold text-text-muted dark:bg-white/10">
                {isMentor ? t('common.student') : 'Mentor'}
              </span>
              {!ctx.taskId && isTaskOverdue && (
                <span className="shrink-0 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                  {t('mentoring.overdue')}
                </span>
              )}
              {isGroupMember && (
                <span className="shrink-0 rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-semibold text-info">
                  {t('mentoring.groupMembers')}
                </span>
              )}
            </div>
            <p className="truncate text-[11.5px] text-text-subtle">
              {t('mentoring.requestChatHeading', { id: ctx.requestId, title: ctx.requestTitle })}
            </p>
            {ctx.groupId && groupParticipants.length > 0 && (
              <div className="mt-1 flex items-center gap-2" title={groupParticipants.map((p) => p.fullName).join(', ')}>
                <div className="flex -space-x-1.5">
                  {groupParticipants.slice(0, 6).map((p) => (
                    <Avatar key={p.id} src={p.avatarUrl || undefined} name={p.fullName} size={18} className="ring-2 ring-surface" />
                  ))}
                </div>
                <span className="truncate text-[11px] font-medium text-text-subtle">
                  {t('mentoring.groupChatParticipantsCount', { groupName: ctx.groupName, count: groupParticipants.length })}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {deal && !ctx.taskId && <MentoringDealBadge status={deal.status} isLocked={deal.isLocked} isPaid={deal.isPaid} className="lg:hidden" />}
          {primaryAction && !ctx.taskId && (
            <Button size="sm" onClick={primaryAction.onClick} leftIcon={primaryAction.icon} className="h-8 rounded-xl text-xs lg:hidden">
              {primaryAction.label}
            </Button>
          )}
          {/* Giai đoạn thương lượng: hành động gửi đề xuất luôn hiện trên header, không giấu trong menu */}
          {!primaryAction && isMentor && !ctx.taskId && ctx.canSendMessage && (
            <>
              {ctx.canAcceptDealByRequest && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAcceptByRequestOpen(true)}
                  title={t('mentoring.priceAndDeadlineByRequest', { price: formatVnd(requestPrice) })}
                  className="h-8 rounded-xl text-xs lg:hidden"
                >
                  {t('mentoring.acceptDealByRequestOption')}
                </Button>
              )}
              {ctx.canCreateDealTicket && (
                <Button size="sm" onClick={() => setIsFormOpen(true)} leftIcon={<Handshake className="h-3.5 w-3.5" />} className="h-8 rounded-xl text-xs lg:hidden">
                  {deal ? t('mentoring.redealBtn') : t('mentoring.redealCreateTicketOption')}
                </Button>
              )}
            </>
          )}
          {/* Khi chưa thành Task: giữ menu Thao tác ở header chat (mobile); khi đã là Workspace: đưa lên header Workspace để không bao giờ bị cắt */}
          {!ctx.taskId && renderActionsDropdown('lg:hidden')}
          {ctx.taskId && (
            <button
              type="button"
              onClick={() => setIsDesktopChatOpen(false)}
              title="Thu gọn Chat (Chế độ tập trung)"
              aria-label="Thu gọn Chat"
              className="hidden h-8 w-8 items-center justify-center rounded-xl border border-slate-200/75 bg-white/75 text-text-muted transition hover:bg-white hover:text-text dark:border-white/10 dark:bg-white/5 lg:inline-flex"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Ngữ cảnh Request */}
      <div className="border-b border-border bg-surface-2 px-4 py-2 text-xs sm:px-6 lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setIsRequestPanelOpen((v) => !v)}
            className="flex min-w-0 items-center gap-2 text-left text-text-muted hover:text-text"
            aria-expanded={isRequestPanelOpen}
          >
            <FileText className="h-4 w-4 shrink-0 text-text-subtle" />
            <span className="shrink-0 font-semibold text-text">{MENTORING_REQUEST_FLOW_STATUS_LABELS[ctx.requestStatus] || ctx.requestStatus}</span>
            <span className="text-text-subtle">·</span>
            <span className="truncate">
              {t('mentoring.budgetBudgetLabel', { budget: requestPrice ? formatVnd(requestPrice) : t('mentoring.negotiableBudget') })}
              {ctx.expectedDeadline ? t('mentoring.desiredBeforeDate', { date: format(new Date(ctx.expectedDeadline), 'dd/MM/yyyy') }) : ''}
            </span>
            {isRequestPanelOpen ? <ChevronUp className="h-4 w-4 shrink-0 text-text-subtle" /> : <ChevronDown className="h-4 w-4 shrink-0 text-text-subtle" />}
          </button>
          <button type="button" onClick={openRequestDetail} className="shrink-0 font-semibold text-text-muted hover:text-text hover:underline">
            {t('mentoring.openRequestDetailArrow')}
          </button>
        </div>
        {isRequestPanelOpen && (
          <div className="mt-2 grid gap-2 pb-1 text-text-muted sm:grid-cols-2">
            <p className="sm:col-span-2 whitespace-pre-wrap text-text">{ctx.requestDescription}</p>
            <p>
              {t('mentoring.requestTypeChatLabel')}<b>{ctx.requestType === 'DIRECT' ? t('mentoring.directRequestChat') : t('mentoring.generalRequestChat')}</b>
              {ctx.industryName ? ` · ${ctx.industryName}` : ''}
            </p>
            <p>
              {t('mentoring.taskTypeChatLabel')}<b>{MENTORING_TASK_TYPE_LABELS[ctx.taskType || ''] || ctx.taskType}</b>
            </p>
            <p>
              {t('mentoring.workingModeChatLabel')}<b>{MENTORING_WORKING_MODE_LABELS[ctx.workingMode || ''] || ctx.workingMode}</b> ·{' '}
              {MENTORING_PARTICIPATION_LABELS[ctx.participationType || ''] || ctx.participationType}
            </p>
            <p>
              {t('mentoring.mentorResponseChatLabel')}<b>{MENTORING_RESPONSE_STATUS_LABELS[ctx.responseStatus || ''] || ctx.responseStatus}</b>
              {ctx.respondedAt ? t('mentoring.atTimeSuffix', { time: format(new Date(ctx.respondedAt), 'dd/MM/yyyy HH:mm') }) : ''}
            </p>
          </div>
        )}
      </div>

      {/* Dải trạng thái: chỉ đọc · Deal đã khóa chờ thanh toán · Task đang chạy · Task đã kết thúc */}
      {ctx.readOnly && !isTaskFinished && (
        <MentoringStatusStrip tone="gold" icon={<AlertTriangle />}>
          {t('mentoring.chatReadOnlyReviewOnly', { reason: ctx.readOnlyReason })}
        </MentoringStatusStrip>
      )}
      {isDealLockedUnpaid && (
        <MentoringStatusStrip
          tone="brand"
          icon={<CreditCard />}
          action={!deal?.canPay ? <span className="font-medium">{t('mentoring.waitingStudentPayment')}</span> : undefined}
        >
          {t('mentoring.dealVersionFinalized', { version: deal?.version, price: formatVnd(Number(deal?.agreedPrice)) })}
          {lastPaymentStatus && lastPaymentStatus !== 'PAID'
            ? t('mentoring.lastPaymentAttemptPrefix', { status: PAYMENT_STATUS_KEY_MAP[lastPaymentStatus] ? t(PAYMENT_STATUS_KEY_MAP[lastPaymentStatus]) : lastPaymentStatus })
            : ''}
        </MentoringStatusStrip>
      )}
      {ctx.taskId && !isTaskFinished && (
        <MentoringStatusStrip
          tone="neutral"
          icon={<ClipboardCheck />}
          action={
            <button type="button" onClick={() => setIsTaskOpen(true)} className="font-semibold text-primary-solid hover:underline">
              {t('mentoring.viewTaskBtn')}
            </button>
          }
        >
          Task #{ctx.taskId} · {MENTORING_TASK_STATUS_LABELS[currentTaskStatus || ''] || currentTaskStatus}
          {taskDetail?.overview?.deadline ? ` · Deadline ${format(new Date(taskDetail.overview.deadline), 'HH:mm dd/MM/yyyy')}` : ''}
        </MentoringStatusStrip>
      )}
      {isTaskFinished && (
        <MentoringStatusStrip
          tone={currentTaskStatus === 'COMPLETED' ? 'mint' : 'neutral'}
          icon={<CheckCircle2 />}
          action={canReviewMentor && myReview ? <span className="font-semibold">{t('mentoring.youRatedRating', { rating: myReview.rating })}</span> : undefined}
        >
          {currentTaskStatus === 'COMPLETED'
            ? t('mentoring.taskCompleted')
            : currentTaskStatus === 'CANCELLED'
              ? t('mentoring.taskStopped')
              : t('mentoring.taskResolvedByAdmin')}{' '}
          {t('mentoring.chatReadOnlyNotice')}
        </MentoringStatusStrip>
      )}
      {isReviewOpen && (
        <MentorReviewModal
          mentorName={ctx.mentorName || 'Mentor'}
          isSubmitting={submitReview.isPending}
          onClose={() => setIsReviewOpen(false)}
          onSubmit={(rating, comment) => submitReview.mutate({ rating, comment })}
        />
      )}

      {/* Banner các Ticket xử lý Task (UC109: Gia hạn, Điều chỉnh, Phân chia tiền & UC110: Nghiệm thu Task & UC111: Settlement Ticket) */}
      {ctx.taskId && !isTaskFinished && (
        <div ref={resolutionAnchorRef}>
        <MentoringTaskResolutionBanner
          taskId={ctx.taskId}
          activeExtension={taskDetail?.activeExtension}
          activeAmendment={taskDetail?.activeAmendment}
          activeSettlementProposal={taskDetail?.activeSettlementProposal}
          latestCompletion={taskDetail?.latestCompletion}
          activeTicket={taskDetail?.activeTicket}
          taskStatus={taskDetail?.overview?.status || ctx.taskStatus}
          canConfirmCompletion={taskDetail?.permissions?.canConfirmCompletion}
          canSubmitSettlementTicket={taskDetail?.permissions?.canSubmitSettlementTicket}
          canCreateDisputeTicket={taskDetail?.permissions?.canCreateDisputeTicket}
          canSubmitDisputeEvidence={taskDetail?.permissions?.canSubmitDisputeEvidence}
          isStudent={isStudent}
          isMentor={isMentor}
          onOpenTopUpPayment={openTopUpPayment}
          onOpenReviewCompletion={() => setIsReviewCompletionOpen(true)}
          onOpenSubmitSettlementTicket={() => setIsSubmitSettlementTicketOpen(true)}
          onOpenCreateDispute={() => setIsCreateDisputeOpen(true)}
          onOpenAddEvidence={() => setIsAddEvidenceOpen(true)}
          onOpenTaskReport={() => setIsTaskReportOpen(true)}
          onOpenTicketDiscussion={() => setIsTicketDiscussionOpen(true)}
          onRefresh={() => {
            refetchTask()
            refetch()
          }}
        />
        </div>
      )}

      {/* Dòng thời gian: tin nhắn + Deal Ticket */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto bg-[#f8f9fa]/50 px-4 py-4 dark:bg-bg sm:px-6"
      >
        {isFetchingNextPage && (
          <div className="flex justify-center py-2">
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-bold text-text-subtle shadow-xs">
              {t('mentoring.loadingOlderMessages')}
            </span>
          </div>
        )}

        {isLoadingMessages ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
            <Skeleton className="h-40 w-3/4" />
          </div>
        ) : timeline.length === 0 ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center space-y-2 p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary-solid">
              <MessagesSquare className="h-6 w-6" />
            </div>
            <p className="font-display text-sm font-bold text-text">{ctx.taskId ? t('mentoring.workspaceChatEmptyTitle') : t('mentoring.startChatAboutRequest')}</p>
            <p className="max-w-sm text-xs leading-relaxed text-text-subtle">
              {ctx.taskId
                ? t('mentoring.workspaceChatEmptyDesc')
                : isMentor
                  ? t('mentoring.chatMentorInstructions')
                  : t('mentoring.chatMenteeInstructions')}
            </p>
          </div>
        ) : (
          timeline.map((item, index) => {
            if (item.kind === 'message') {
              if (parseAdjustmentMessage(item.message.content)) return renderTicketItem(item)
              return (
                <MessageBubble
                  key={`m-${item.message.id}`}
                  message={item.message}
                  isMe={item.message.senderId === currentUserId}
                  isGroup={isGroupChat}
                  position={bubblePosition(index)}
                />
              )
            }
            return renderTicketItem(item)
          })
        )}
      </div>

      {/* Ô nhập tin nhắn */}
      <div className="border-t border-border bg-surface p-3">
        {!ctx.canSendMessage ? (
          <div className="rounded-2xl bg-surface-2 p-3 text-center text-xs font-bold text-text-subtle">
            {isTaskFinished ? t('mentoring.taskEndedCannotChat') : ctx.readOnlyReason || t('mentoring.conversationReadOnly')}
          </div>
        ) : (
          <MessageInput onSendMessage={handleSendMessage} />
        )}
      </div>
    </div>

      {/* Cột Workspace / Thỏa thuận */}
      <aside
        className={cn(
          'min-h-0 flex-col gap-4',
          ctx.taskId ? cn('min-w-0 flex-1 overflow-visible lg:order-1 lg:flex', mobileChatVisible ? 'hidden' : 'flex') : 'hidden w-80 shrink-0 overflow-y-auto lg:flex',
        )}
        aria-label={ctx.taskId ? t('mentoring.navMessages', 'Không gian làm việc') : t('mentoring.chatPanelTitle', 'Thỏa thuận')}
      >
        {ctx.taskId ? (
          <MentoringTaskWorkspacePanel
            taskId={ctx.taskId}
            taskDetail={taskDetail}
            activeTab={workspaceTab}
            onTabChange={setWorkspaceTab}
            activityMessages={activityMessages}
            requestHistory={ticketHistoryItems.length > 0 ? ticketHistoryItems.map((it) => <div key={it.kind === 'ticket' ? `t-${it.snapshot.id}` : `a-${it.message.id}`}>{renderTicketItem(it)}</div>) : null}
            hasMoreActivity={Boolean(hasNextPage)}
            isLoadingMoreActivity={isFetchingNextPage}
            onLoadMoreActivity={() => fetchNextPage()}
            groupLabel={ctx.groupId && groupParticipants.length > 2 ? t('mentoring.groupChatParticipantsCount', { groupName: ctx.groupName, count: groupParticipants.length }) : null}
            onScrollToTicket={scrollToTicket}
            onBack={onBack}
            headerActions={
              <>
                {primaryAction && (
                  <Button size="sm" onClick={primaryAction.onClick} leftIcon={primaryAction.icon} className="h-8 rounded-xl text-xs shadow-xs">
                    {primaryAction.label}
                  </Button>
                )}
                {renderActionsDropdown()}
                {!isDesktopChatOpen && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDesktopChatOpen(true)}
                    leftIcon={<PanelRightOpen className="h-4 w-4" />}
                    className="hidden h-8 rounded-xl border-brand-200 bg-brand-50/80 text-xs text-brand-700 hover:bg-brand-100/80 dark:border-brand-500/30 dark:bg-brand-500/15 dark:text-brand-300 lg:inline-flex"
                  >
                    {t('mentoring.workspaceTabChat')}
                  </Button>
                )}
              </>
            }
            onRefresh={() => refetchTask()}
          />
        ) : (
        <>
        <section className="rounded-3xl border border-border bg-surface p-5">
          <h3 className="text-sm font-semibold text-text">{t('mentoring.chatPanelTitle', 'Thỏa thuận')}</h3>
          <ol className="mt-4">
            {flowSteps.map((s, i) => (
              <li key={s.key} className="relative flex items-center gap-3 pb-4 last:pb-0">
                {i < flowSteps.length - 1 && (
                  <span className={cn('absolute left-3 top-6 h-[calc(100%-1.5rem)] w-px', s.done ? 'bg-success' : 'bg-border')} aria-hidden />
                )}
                <span
                  className={cn(
                    'relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                    s.done ? 'bg-success text-white' : s.current ? 'bg-primary-solid text-on-primary ring-4 ring-primary-soft' : 'bg-surface-3 text-text-subtle'
                  )}
                >
                  {s.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className={cn('text-sm', s.current ? 'font-semibold text-text' : s.done ? 'text-text-muted' : 'text-text-subtle')}>
                  {s.label}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="shrink-0 overflow-hidden rounded-3xl border border-border bg-surface p-5">
          {deal ? (
            <>
              {/* Giá và trạng thái nổi bật trên nền xanh đậm thương hiệu */}
              <div className="relative -mx-5 -mt-5 overflow-hidden bg-gradient-to-br from-[#1F2A44] to-[#2B3A5E] px-5 pb-5 pt-4 text-white">
                <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-[#F27024]/30 blur-xl" aria-hidden />
                <p className="relative text-xs text-[#B9C3DA]">
                  {t('mentoring.dealTicketHeading')}
                  {t('mentoring.dealTicketVersionSuffix', { version: deal.version })}
                </p>
                <p className="relative mt-1 font-display text-[30px] font-bold tabular-nums tracking-tight">{formatVnd(Number(deal.agreedPrice))}</p>
                <div className="relative mt-2">
                  <MentoringDealBadge status={deal.status} isLocked={deal.isLocked} isPaid={deal.isPaid} />
                </div>
              </div>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-text-subtle">{t('mentoring.dealDeadline', 'Hạn hoàn thành')}</dt>
                  <dd className="font-medium text-text">{deal.deadline ? format(new Date(deal.deadline), 'dd/MM/yyyy') : '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-subtle">{t('mentoring.modeLabel').replace(':', '').trim()}</dt>
                  <dd className="text-right font-medium text-text">
                    {MENTORING_WORKING_MODE_LABELS[deal.workingMode || ''] || '—'} · {MENTORING_PARTICIPATION_LABELS[deal.participationType || ''] || '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-subtle">{t('mentoring.taskTypeShort', 'Loại hỗ trợ')}</dt>
                  <dd className="text-right font-medium text-text">{MENTORING_TASK_TYPE_LABELS[deal.taskType || ''] || deal.taskType || '—'}</dd>
                </div>
              </dl>
              {deal.taskScope && <p className="mt-4 line-clamp-4 text-sm leading-6 text-text-muted">{deal.taskScope}</p>}
            </>
          ) : (
            <p className="text-sm leading-6 text-text-subtle">
              {isMentor
                ? t('mentoring.panelNoDealMentor', 'Chưa có đề xuất. Thống nhất phạm vi, giá và thời hạn với học viên rồi gửi đề xuất.')
                : t('mentoring.panelNoDealStudent', 'Mentor chưa gửi đề xuất. Khi có, bạn xác nhận và thanh toán ngay tại đây.')}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {studentMustAnswer && latestActions?.onConfirm && (
              <Button
                onClick={latestActions.onConfirm}
                disabled={confirmMutation.isPending}
                leftIcon={confirmMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                className="w-full rounded-xl"
              >
                {t('mentoring.confirmAndPayBtn')}
              </Button>
            )}
            {studentMustAnswer && latestActions?.onRevert && (
              <Button variant="outline" onClick={latestActions.onRevert} className="w-full rounded-xl">
                {t('mentoring.requestAdjustmentBtn')}
              </Button>
            )}
            {primaryAction && (
              <Button onClick={primaryAction.onClick} leftIcon={primaryAction.icon} className="w-full rounded-xl">
                {primaryAction.label}
              </Button>
            )}
            {!primaryAction && mentorCanPropose && (
              <Button onClick={() => setIsFormOpen(true)} leftIcon={<Handshake className="h-4 w-4" />} className="w-full rounded-xl">
                {deal ? t('mentoring.redealBtn') : t('mentoring.redealCreateTicketOption')}
              </Button>
            )}
            {!primaryAction && mentorCanPropose && ctx.canAcceptDealByRequest && (
              <Button variant="outline" onClick={() => setIsAcceptByRequestOpen(true)} className="w-full rounded-xl">
                {t('mentoring.acceptDealByRequestOption')}
              </Button>
            )}
            {ctx.taskId && (
              <Button variant="outline" onClick={() => setIsTaskOpen(true)} leftIcon={<ClipboardCheck className="h-4 w-4" />} className="w-full rounded-xl">
                {t('mentoring.viewTaskBtn')}
              </Button>
            )}
            {studentMustAnswer && latestActions?.onReject && (
              <button type="button" onClick={latestActions.onReject} className="py-1 text-sm font-semibold text-danger hover:underline">
                {t('mentoring.rejectBtn')}
              </button>
            )}
            {deal && (
              <button type="button" onClick={() => setIsHistoryOpen(true)} className="inline-flex items-center justify-center gap-1.5 py-1 text-xs font-semibold text-text-muted hover:text-text">
                <History className="h-3.5 w-3.5" />
                {t('mentoring.dealVersionHistoryAction')}
              </button>
            )}
          </div>
        </section>

        <section className="rounded-3xl border border-border bg-surface p-5 text-sm">
          <p className="text-xs text-text-subtle">{t('mentoring.requestChatHeading', { id: ctx.requestId, title: '' }).replace(/ · $/, '')}</p>
          <p className="mt-1 line-clamp-2 font-semibold text-text">{ctx.requestTitle}</p>
          <p className="mt-2 text-text-subtle">
            {t('mentoring.budgetBudgetLabel', { budget: requestPrice ? formatVnd(requestPrice) : t('mentoring.negotiableBudget') })}
          </p>
          <button type="button" onClick={openRequestDetail} className="mt-3 text-sm font-semibold text-primary-solid hover:underline">
            {t('mentoring.openRequestDetailArrow')}
          </button>
        </section>
        </>
        )}
      </aside>

      {/* Dialog: Chấp nhận Deal theo Request */}
      {isAcceptByRequestOpen && typeof document !== 'undefined' && <DialogFrame
          onClose={() => setIsAcceptByRequestOpen(false)}
          zIndexClassName="z-[100]"
          maxWidthClassName="max-w-md"
          className="space-y-4 p-6 text-left"
        >
            <h4 className="font-display text-base font-bold text-text">{t('mentoring.acceptDealByRequestHeading')}</h4>
            <p className="text-xs text-text-subtle">
              {t('mentoring.createDealTicketFromRequestNotice')}
            </p>
            <ul className="space-y-1.5 rounded-2xl bg-cream-100/70 p-3 text-xs text-text-muted dark:bg-white/5">
              <li>{t('mentoring.dealPriceLabel')}<b>{formatVnd(requestPrice)}</b> {t('mentoring.studentMaxBudgetNote')}</li>
              <li>Deadline: <b>{ctx.expectedDeadline ? format(new Date(ctx.expectedDeadline), 'dd/MM/yyyy HH:mm') : '—'}</b></li>
              <li>{t('mentoring.taskTypeChatLabel')}<b>{MENTORING_TASK_TYPE_LABELS[ctx.taskType || ''] || ctx.taskType}</b></li>
              <li>{t('mentoring.workingModeChatLabel')}<b>{MENTORING_WORKING_MODE_LABELS[ctx.workingMode || ''] || ctx.workingMode}</b></li>
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setIsAcceptByRequestOpen(false)} disabled={proposeMutation.isPending}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleAcceptByRequest}
                disabled={proposeMutation.isPending}
                leftIcon={proposeMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ThumbsUp className="h-4 w-4" />}
                className="rounded-xl font-bold"
              >
                {t('mentoring.sendDealTicket')}
              </Button>
            </div>
          </DialogFrame>}

      {/* Dialog: Từ chối */}
      {rejectTarget !== null && typeof document !== 'undefined' && <DialogFrame
          onClose={() => setRejectTarget(null)}
          zIndexClassName="z-[100]"
          maxWidthClassName="max-w-md"
          className="space-y-4 p-6 text-left"
        >
            <h4 className="font-display text-base font-bold text-text">{t('mentoring.rejectDealTicketVersionHeading', { version: rejectTarget })}</h4>
            <p className="text-xs leading-relaxed text-text-muted">
              {t('mentoring.rejectProposalNotice')}
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('mentoring.rejectDealReasonPlaceholder')}
              className="w-full rounded-2xl border border-border bg-surface p-3 text-xs text-text focus:border-danger focus:outline-none dark:bg-[#2d2e30]"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRejectTarget(null)} disabled={rejectMutation.isPending}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" onClick={handleReject} disabled={rejectMutation.isPending} className="rounded-xl bg-danger text-text-inverse hover:opacity-90">
                {rejectMutation.isPending ? t('common.processing') : t('mentoring.reject')}
              </Button>
            </div>
          </DialogFrame>}

      {/* Dialog: Yêu cầu điều chỉnh */}
      {adjustTarget !== null && (() => {
        const targetSnap = snapshots.find((s) => s.version === adjustTarget)
        const currentPrice = targetSnap ? targetSnap.agreedPrice : deal?.agreedPrice
        const currentDeadline = targetSnap ? targetSnap.deadline : deal?.deadline
        if (typeof document === 'undefined') return null
        return <DialogFrame
            onClose={() => setAdjustTarget(null)}
            zIndexClassName="z-[100]"
            maxWidthClassName="max-w-md"
            className="space-y-4 p-6 text-left"
          >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning text-text-inverse shadow-xs">
                  <RefreshCw className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="font-display text-base font-bold text-text">
                    {t('mentoring.sendAdjustmentTicketTitle')}
                  </h4>
                  <p className="text-xs text-warning font-bold">
                    {t('mentoring.adjustDealTicketVersion', { version: adjustTarget })}
                  </p>
                </div>
              </div>

              {/* Tóm tắt điều khoản phiên bản hiện tại */}
              <div className="rounded-2xl border border-warning-border bg-warning-soft p-3 text-xs text-text-muted space-y-1">
                <div className="flex justify-between">
                  <span className="text-text-subtle">{t('mentoring.currentProposedPriceLabel')}</span>
                  <span className="font-bold text-warning">{formatVnd(Number(currentPrice || 0))}</span>
                </div>
                {currentDeadline && (
                  <div className="flex justify-between">
                    <span className="text-text-subtle">{t('mentoring.currentDeadlineLabel')}</span>
                    <span className="font-semibold">{format(new Date(currentDeadline), 'dd/MM/yyyy HH:mm')}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text">
                  {t('mentoring.desiredAdjustmentContent')}
                </label>
                <textarea
                  rows={3}
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder={t('mentoring.adjustDealNotePlaceholder')}
                  className="w-full rounded-2xl border border-border-strong bg-surface p-3 text-xs text-text focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button variant="ghost" size="sm" onClick={() => setAdjustTarget(null)} disabled={adjustMutation.isPending}>
                  {t('common.cancel')}
                </Button>
                <Button
                  size="sm"
                  onClick={handleRequestAdjustment}
                  disabled={adjustMutation.isPending}
                  className="rounded-xl font-bold bg-primary-solid text-on-primary hover:bg-primary-hover"
                  leftIcon={adjustMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                >
                  {adjustMutation.isPending ? t('common.processing') : t('mentoring.sendAdjustmentTicketBtn')}
                </Button>
              </div>
            </DialogFrame>
      })()}

      {/* Modal chi tiết một phiên bản Ticket */}
      {ticketModal && (() => {
        const actions = actionsFor(ticketModal.version)
        const isAdj = ticketModal.ticket.ticketType === 'ADJUSTMENT'
        const mentorCanReissue = isMentor && Boolean(ctx?.canCreateDealTicket)
        return (
          <MentoringTicketDetailModal
            isOpen
            onClose={() => setTicketModal(null)}
            ticket={ticketModal.ticket}
            isRecipient={isStudent}
            canAct={!isAdj && actions.canAct}
            onConfirm={!isAdj && actions.onConfirm ? async () => { setTicketModal(null); await actions.onConfirm?.() } : undefined}
            onReject={!isAdj && actions.onReject ? () => { setTicketModal(null); actions.onReject?.() } : undefined}
            onRevert={isAdj
              ? (mentorCanReissue ? () => { setTicketModal(null); setIsFormOpen(true) } : undefined)
              : (actions.onRevert ? () => { setTicketModal(null); actions.onRevert?.() } : undefined)}
            onPay={!isAdj && actions.onPay ? () => { setTicketModal(null); actions.onPay?.() } : undefined}
            isConfirming={confirmMutation.isPending}
            isRejecting={rejectMutation.isPending}
          />
        )
      })()}

      {isFormOpen && (
        <MentoringDealFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          conversationId={conversationId}
          deal={deal}
          requestDefaults={{
            title: ctx.requestTitle,
            description: ctx.requestDescription,
            budgetMin: ctx.budgetMin,
            budgetMax: ctx.budgetMax,
            expectedDeadline: ctx.expectedDeadline,
            workingMode: ctx.workingMode,
            participationType: ctx.participationType,
            taskType: ctx.taskType,
          }}
        />
      )}

      {isPaymentOpen && paymentDeal && (
        <MentoringTaskPaymentModal
          isOpen={isPaymentOpen}
          onClose={() => {
            setIsPaymentOpen(false)
            setTopUpAmendment(null)
            refetch()
            refetchTask()
          }}
          deal={paymentDeal}
          topUpAmendment={topUpAmendment}
          onSuccess={() => {
            refetch()
            refetchTask()
          }}
        />
      )}

      {isHistoryOpen && deal && (
        <MentoringDealActionModal isOpen={isHistoryOpen} onClose={() => setIsHistoryOpen(false)} dealId={deal.id} hideOpenChat />
      )}

      <MentoringTaskDetailModal isOpen={isTaskOpen} onClose={() => setIsTaskOpen(false)} taskId={ctx.taskId} />

      {/* Modals nghiệp vụ UC109: Gia hạn, Điều chỉnh, Thỏa thuận dừng Task */}
      {isExtensionModalOpen && ctx.taskId && (
        <MentoringDeadlineExtensionModal
          isOpen={isExtensionModalOpen}
          onClose={() => setIsExtensionModalOpen(false)}
          taskId={ctx.taskId}
          currentDeadline={taskDetail?.overview?.deadline || ctx.expectedDeadline || new Date().toISOString()}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {isAmendmentModalOpen && ctx.taskId && (
        <MentoringTaskAmendmentModal
          isOpen={isAmendmentModalOpen}
          onClose={() => setIsAmendmentModalOpen(false)}
          taskId={ctx.taskId}
          currentScope={taskDetail?.overview?.taskScope || ctx.requestDescription || ''}
          currentExpectedResult={taskDetail?.deal?.expectedResult || ''}
          currentPrice={taskDetail?.overview?.agreedPrice || Number(deal?.agreedPrice) || 0}
          currentDeadline={taskDetail?.overview?.deadline || ctx.expectedDeadline || undefined}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {isSettlementModalOpen && ctx.taskId && (
        <MentoringSettlementProposalModal
          isOpen={isSettlementModalOpen}
          onClose={() => setIsSettlementModalOpen(false)}
          taskId={ctx.taskId}
          totalBudget={taskDetail?.overview?.escrowBalance ?? taskDetail?.overview?.agreedPrice ?? Number(deal?.agreedPrice ?? 0)}
          requiresRefundAccount={isStudent && taskDetail?.permissions?.hasRefundAccount === false}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC110: Modal nộp kết quả hoàn thành Task (Mentor) */}
      {isSubmitCompletionOpen && ctx.taskId && (
        <MentoringTaskCompletionModal
          isOpen={isSubmitCompletionOpen}
          onClose={() => setIsSubmitCompletionOpen(false)}
          taskId={ctx.taskId}
          taskTitle={taskDetail?.overview?.taskTitle}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC110: Modal xem xét & nghiệm thu hoàn thành Task (Student) */}
      {isReviewCompletionOpen && ctx.taskId && taskDetail?.latestCompletion && (
        <MentoringTaskReviewModal
          isOpen={isReviewCompletionOpen}
          onClose={() => setIsReviewCompletionOpen(false)}
          taskId={ctx.taskId}
          completion={taskDetail.latestCompletion}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC111: Modal gửi Settlement Ticket đã thỏa thuận lên Admin */}
      {isSubmitSettlementTicketOpen && ctx.taskId && (
        <MentoringSubmitSettlementTicketModal
          isOpen={isSubmitSettlementTicketOpen}
          onClose={() => setIsSubmitSettlementTicketOpen(false)}
          taskId={ctx.taskId}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC112: Modal mở Dispute Ticket khiếu nại tranh chấp */}
      {isCreateDisputeOpen && ctx.taskId && (
        <MentoringCreateDisputeModal
          isOpen={isCreateDisputeOpen}
          onClose={() => setIsCreateDisputeOpen(false)}
          taskId={ctx.taskId}
          taskTitle={taskDetail?.overview?.taskTitle}
          isRequester={isStudent}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC113: Modal xem & bổ sung bằng chứng tranh chấp */}
      {isAddEvidenceOpen && ctx.taskId && taskDetail?.activeTicket && (
        <MentoringAddEvidenceModal
          isOpen={isAddEvidenceOpen}
          onClose={() => setIsAddEvidenceOpen(false)}
          taskId={ctx.taskId}
          ticket={taskDetail.activeTicket}
          isStudent={isStudent}
          onSuccess={() => {
            refetchTask()
            refetch()
          }}
        />
      )}

      {/* UC114: Modal xem báo cáo kết quả Task & Tài chính */}
      {isTaskReportOpen && ctx.taskId && (
        <MentoringTaskReportModal
          isOpen={isTaskReportOpen}
          onClose={() => setIsTaskReportOpen(false)}
          taskId={ctx.taskId}
          isStudent={isStudent}
          isMentor={isMentor}
        />
      )}

      {/* UC119: Modal trao đổi & hòa giải 3 bên trong Ticket tranh chấp */}
      {isTicketDiscussionOpen && taskDetail?.activeTicket && (
        <MentoringTicketDiscussionModal
          isOpen={isTicketDiscussionOpen}
          onClose={() => setIsTicketDiscussionOpen(false)}
          ticket={taskDetail.activeTicket}
          currentRole={isMentor ? 'MENTOR' : 'STUDENT'}
        />
      )}
    </div>
  )
}
