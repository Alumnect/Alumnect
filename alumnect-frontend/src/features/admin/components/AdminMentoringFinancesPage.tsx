import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Wallet,
  Search,
  Eye,
  AlertTriangle,
  Landmark,
  Lock,
  ArrowUpRight,
  Undo2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react'
import { Badge, EmptyState, Pagination, Skeleton, SelectDropdown } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useAdminPayoutBalance, useAdminRevenueOverview, useAdminTaskFunds } from '../hooks/useAdmin'
import { AdminTaskLedgerDetailModal } from './AdminTaskLedgerDetailModal'
import { AdminPageBanner } from './AdminVisuals'

export function AdminMentoringFinancesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const taskIdParam = searchParams.get('taskId')

  const [keyword, setKeyword] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [settlementFilter, setSettlementFilter] = useState<string>('ALL')
  const [page, setPage] = useState(0)

  // State mở modal xem sổ quỹ
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isAlertCollapsed, setIsAlertCollapsed] = useState(false)

  useEffect(() => {
    if (taskIdParam) {
      const tid = Number(taskIdParam)
      if (Number.isInteger(tid) && tid > 0) {
        setSelectedTaskId(tid)
        setIsModalOpen(true)
      }
    }
  }, [taskIdParam])

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setSelectedTaskId(null)
    if (searchParams.has('taskId')) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('taskId')
      setSearchParams(nextParams, { replace: true })
    }
  }

  // Lấy danh sách Quỹ Task phân trang cho bảng
  const { data, isLoading, isError, error, refetch } = useAdminTaskFunds({
    keyword: keyword || undefined,
    status: statusFilter !== 'ALL' ? statusFilter : undefined,
    settlementStatus: settlementFilter !== 'ALL' ? settlementFilter : undefined,
    page,
    size: 10,
  })

  // Lấy toàn bộ nhiệm vụ để tính tổng toàn hệ thống (không bị giới hạn theo 10 dòng/trang)
  const { data: allTaskFundsData } = useAdminTaskFunds({
    page: 0,
    size: 1000,
  })

  // Số liệu quỹ đang quản lý (ký quỹ, chờ chi Mentor, chờ hoàn học viên) tích hợp từ tổng quan tài chính
  const { data: fundOverview } = useAdminRevenueOverview()

  const payoutBalance = useAdminPayoutBalance()

  const formatVnd = (amount?: number) => {
    if (amount === undefined || amount === null) return '0 ₫'
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount)
  }

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return '—'
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    } catch {
      return dateStr
    }
  }

  const renderSettlementBadge = (status?: string) => {
    switch (status) {
      case 'SETTLED':
        return <Badge tone="success">Đã quyết toán</Badge>
      case 'HOLDING_ESCROW':
        return <Badge tone="brand">Đang giữ Escrow</Badge>
      case 'PARTIALLY_SETTLED':
        return <Badge tone="gold">Quyết toán một phần</Badge>
      case 'UNSETTLED':
        return <Badge tone="danger">Chưa quyết toán</Badge>
      default:
        return <Badge tone="neutral">{status || '—'}</Badge>
    }
  }

  const renderTaskStatusBadge = (status?: string) => {
    switch (status) {
      case 'COMPLETED':
        return <Badge tone="success">Hoàn thành</Badge>
      case 'RESOLVED':
        return <Badge tone="brand">Đã xử lý tranh chấp</Badge>
      case 'IN_PROGRESS':
        return <Badge tone="aqua">Đang thực hiện</Badge>
      case 'DISPUTED':
        return <Badge tone="danger">Tranh chấp</Badge>
      case 'CANCELLED':
        return <Badge tone="neutral">Đã hủy</Badge>
      case 'SUBMITTED':
        return <Badge tone="gold">Chờ nghiệm thu</Badge>
      default:
        return <Badge tone="neutral">{status || 'Chuẩn bị'}</Badge>
    }
  }

  const tasks = data?.content || []
  const totalElements = data?.totalElements || 0
  const totalPages = data?.totalPages || 0

  // Tính tổng toàn bộ nhiệm vụ trong hệ thống
  const allTasks = allTaskFundsData?.content || tasks
  const totalTaskCount = allTaskFundsData?.totalElements ?? totalElements
  const grandTotalCollected = allTasks.reduce((sum, t) => sum + (t.totalCollected || 0), 0)
  const grandEscrowHolding = allTasks.reduce((sum, t) => sum + (t.escrowHoldingAmount || 0), 0)
  const grandTotalPayout = allTasks.reduce((sum, t) => sum + (t.totalPayout || 0), 0)
  const grandTotalRefund = allTasks.reduce((sum, t) => sum + (t.totalRefund || 0), 0)

  const alertTasks = [...tasks]
    .filter((t) => t.hasFinanceAlert)
    .sort((a, b) => {
      // 1. Ưu tiên số lượt ping nhiều hơn
      const pingsA = a.pingCount ?? 1
      const pingsB = b.pingCount ?? 1
      if (pingsB !== pingsA) return pingsB - pingsA

      // 2. Ưu tiên thời điểm ping/sự cố mới nhất
      const timeA = new Date(a.lastPingAt || a.financeIssueReportedAt || a.updatedAt || 0).getTime()
      const timeB = new Date(b.lastPingAt || b.financeIssueReportedAt || b.updatedAt || 0).getTime()
      return timeB - timeA
    })

  const handleOpenDetail = (taskId: number) => {
    setSelectedTaskId(taskId)
    setIsModalOpen(true)
  }

  const handleResetFilters = () => {
    setKeyword('')
    setStatusFilter('ALL')
    setSettlementFilter('ALL')
    setPage(0)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 text-text">
      {/* 1. Dải đầu trang + số dư kênh chi PayOS */}
      <AdminPageBanner
        title="Sổ quỹ Mentoring"
        scene="ledger"
        actions={
          <div
            className="inline-flex items-center gap-3 rounded-2xl border border-[#F3D9C8] bg-white/80 px-4 py-2.5 backdrop-blur dark:border-border dark:bg-surface"
            title={
              payoutBalance.isError
                ? (payoutBalance.error as Error)?.message || 'Không đọc được số dư Kênh chi PayOS (kiểm tra key và IP whitelist)'
                : undefined
            }
          >
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#1F2A44] text-white">
              <Landmark className="h-4 w-4" />
            </span>
            <span>
              <span className="block text-xs text-text-subtle">Số dư kênh chi PayOS</span>
              <span className={`block font-display text-base font-bold tabular-nums ${payoutBalance.isError ? 'text-danger' : 'text-text'}`}>
                {payoutBalance.isLoading ? '…' : payoutBalance.isError ? 'Không khả dụng' : formatVnd(payoutBalance.data)}
              </span>
            </span>
          </div>
        }
      />

      {/* Cảnh báo sự cố dòng tiền & khiếu nại đối soát */}
      {alertTasks.length > 0 && (
        <section
          aria-label="Cảnh báo sự cố dòng tiền"
          className="rounded-2xl border border-danger/40 bg-danger-soft/60 p-4 space-y-3 transition-all"
        >
          <div
            className="flex items-center justify-between cursor-pointer select-none group"
            onClick={() => setIsAlertCollapsed((prev) => !prev)}
          >
            <div className="flex items-center gap-2 text-danger">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-bold">
                Có {alertTasks.length} nhiệm vụ có sự cố dòng tiền / khiếu nại đối soát cần xử lý!
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-danger px-2.5 py-0.5 text-xs font-bold text-white">
                Cần đối soát
              </span>
              <button
                type="button"
                className="p-1 rounded-lg hover:bg-danger/20 text-danger transition cursor-pointer"
                title={isAlertCollapsed ? 'Mở rộng danh sách' : 'Thu gọn danh sách'}
                aria-label={isAlertCollapsed ? 'Mở rộng danh sách sự cố' : 'Thu gọn danh sách sự cố'}
                onClick={(e) => {
                  e.stopPropagation()
                  setIsAlertCollapsed((prev) => !prev)
                }}
              >
                {isAlertCollapsed ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {!isAlertCollapsed && (
            <div className="max-h-72 overflow-y-auto divide-y divide-danger/20 rounded-xl border border-danger/20 bg-surface [scrollbar-width:thin]">
              {alertTasks.map((t) => (
                <div
                  key={t.taskId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 hover:bg-danger-soft/30 transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-danger">#{t.taskId}</span>
                      <span className="font-semibold text-sm text-text">{t.taskTitle}</span>
                      {t.pingCount && t.pingCount > 1 ? (
                        <span className="rounded bg-rose-500/15 text-rose-600 border border-rose-500/30 px-1.5 py-0.5 text-xs font-extrabold animate-pulse">
                          🔔 Đã nhắc {t.pingCount} lần
                        </span>
                      ) : null}
                      {t.failedLedgersCount && t.failedLedgersCount > 0 ? (
                        <span className="rounded bg-danger/10 text-danger border border-danger/30 px-1.5 py-0.5 text-xs font-bold">
                          {t.failedLedgersCount} lệnh chi lỗi
                        </span>
                      ) : null}
                    </div>
                    {t.financeIssueReason && (
                      <p className="text-xs text-danger font-medium">
                        <strong>Lý do phản ánh:</strong> {t.financeIssueReason}
                      </p>
                    )}
                    <p className="text-xs text-text-subtle">
                      {t.financeIssueReportedBy ? `Bởi: ${t.financeIssueReportedBy} • ` : ''}
                      {t.lastPingAt || t.financeIssueReportedAt ? `Gần nhất: ${formatDateTime(t.lastPingAt || t.financeIssueReportedAt!)} • ` : ''}
                      Học viên: <strong>{t.student?.fullName || 'N/A'}</strong> • Mentor: <strong>{t.mentor?.fullName || 'N/A'}</strong>
                    </p>
                  </div>

                  <Button
                    size="sm"
                    onClick={() => handleOpenDetail(t.taskId)}
                    className="shrink-0 text-xs font-bold bg-danger hover:bg-danger/90 text-white gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Đối soát & Xử lý ngay
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. Quỹ đang quản lý — không phải doanh thu (tích hợp lên Sổ quỹ ký quỹ) */}
      <section aria-label="Quỹ đang quản lý" className="rounded-3xl border border-border bg-surface p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#FFF4E0] text-[#C27C00]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-text">Quỹ đang quản lý — không phải doanh thu</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-border bg-surface-2/60 px-4 py-3">
                <p className="text-xs font-semibold text-text-subtle">Đang giữ ký quỹ</p>
                <p className="mt-1 font-display text-lg font-bold tabular-nums text-text">
                  {formatVnd(fundOverview?.escrowHolding ?? grandEscrowHolding)}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-2/60 px-4 py-3">
                <p className="text-xs font-semibold text-text-subtle">Chờ chi cho Mentor</p>
                <p className="mt-1 font-display text-lg font-bold tabular-nums text-text">
                  {formatVnd(fundOverview?.pendingMentorPayout ?? 0)}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-2/60 px-4 py-3">
                <p className="text-xs font-semibold text-text-subtle">Chờ hoàn học viên</p>
                <p className="mt-1 font-display text-lg font-bold tabular-nums text-text">
                  {formatVnd(fundOverview?.pendingStudentRefund ?? 0)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Tổng tiền toàn bộ nhiệm vụ trong sổ quỹ Mentoring */}
      <section aria-label="Tổng tiền toàn bộ nhiệm vụ" className="overflow-hidden rounded-2xl border border-border bg-surface">
        <p className="px-4 pt-4 text-sm text-text-subtle">Tổng toàn bộ {totalTaskCount} nhiệm vụ</p>
        <dl className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4">
          {([
            { label: 'Đã thu ký quỹ', value: grandTotalCollected, icon: <Wallet /> },
            { label: 'Đang giữ trong ký quỹ', value: grandEscrowHolding, icon: <Lock /> },
            { label: 'Đã chi cho Mentor', value: grandTotalPayout, icon: <ArrowUpRight /> },
            { label: 'Đã hoàn cho học viên', value: grandTotalRefund, icon: <Undo2 /> },
          ] as const).map((item) => (
            <div key={item.label} className="flex min-w-0 items-center gap-3 px-4 py-4">
              <span className="shrink-0 text-text-subtle">{item.icon}</span>
              <div className="min-w-0">
                <dt className="text-xs text-text-subtle">{item.label}</dt>
                <dd className="mt-1 whitespace-nowrap text-base font-semibold tabular-nums text-text">{formatVnd(item.value)}</dd>
              </div>
            </div>
          ))}
        </dl>
      </section>

      {/* Filter Toolbar */}
      <div className="space-y-4 rounded-3xl border border-border bg-surface p-4">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-text-subtle" />
            <input
              aria-label="Tìm theo Mã Task, Tên Task..."
              type="text"
              placeholder="Tìm theo Mã Task, Tên Task..."
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value)
                setPage(0)
              }}
              className="w-full pl-9 pr-4 py-2 bg-surface-2 border border-border rounded-xl text-sm text-text placeholder:text-text-subtle focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Lọc Trạng thái Task */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-subtle font-medium">Trạng thái Task:</span>
              <SelectDropdown
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(String(val))
                  setPage(0)
                }}
                options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'PREPARATION', label: 'Chuẩn bị' }, { value: 'IN_PROGRESS', label: 'Đang làm' }, { value: 'SUBMITTED', label: 'Chờ duyệt' }, { value: 'COMPLETED', label: 'Hoàn thành' }, { value: 'DISPUTED', label: 'Tranh chấp' }, { value: 'RESOLVED', label: 'Đã phán quyết' }, { value: 'CANCELLED', label: 'Đã hủy' }]}
                placeholder="Tất cả trạng thái"
                className="w-48"
                buttonClassName="h-9 text-xs"
              />
            </div>

            {/* Lọc Trạng thái Quyết toán */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-subtle font-medium">Quyết toán:</span>
              <SelectDropdown
                value={settlementFilter}
                onChange={(val) => {
                  setSettlementFilter(String(val))
                  setPage(0)
                }}
                options={[{ value: 'ALL', label: 'Tất cả quyết toán' }, { value: 'HOLDING_ESCROW', label: 'Đang giữ Escrow' }, { value: 'SETTLED', label: 'Đã quyết toán hoàn tất' }, { value: 'PARTIALLY_SETTLED', label: 'Đã thanh toán một phần' }, { value: 'UNSETTLED', label: 'Chưa quyết toán' }]}
                placeholder="Tất cả quyết toán"
                className="w-52"
                buttonClassName="h-9 text-xs"
              />
            </div>

            {(keyword || statusFilter !== 'ALL' || settlementFilter !== 'ALL') && (
              <Button variant="ghost" size="sm" onClick={handleResetFilters} className="text-xs text-text-muted">
                Đặt lại
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="overflow-hidden rounded-3xl border border-border bg-surface">
        {isLoading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <div className="p-8 text-center space-y-3 text-danger">
            <AlertTriangle className="w-10 h-10 mx-auto" />
            <p className="font-semibold text-sm">Lỗi tải danh sách Sổ quỹ: {(error as any)?.message || 'Vui lòng thử lại.'}</p>
            <Button size="sm" variant="secondary" onClick={() => refetch()}>
              Thử lại
            </Button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Wallet className="w-12 h-12 text-text-subtle" />}
              title="Không tìm thấy nhiệm vụ nào"
              description="Không có nhiệm vụ Mentoring Task nào phù hợp với bộ lọc hiện tại."
              action={
                (keyword || statusFilter !== 'ALL' || settlementFilter !== 'ALL') ? (
                  <Button size="sm" variant="secondary" onClick={handleResetFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs font-bold text-text-subtle border-b border-border">
                <tr>
                  <th className="px-3.5 py-3 w-[28%]">Mã Task & Tiêu đề</th>
                  <th className="px-3 py-3 w-[16%]">Các bên tham gia</th>
                  <th className="px-3 py-3 w-[15%]">Quỹ Escrow</th>
                  <th className="px-3 py-3 w-[15%]">Chi trả & Hoàn tiền</th>
                  <th className="px-3 py-3 w-[14%]">Trạng thái & Quyết toán</th>
                  <th className="px-3.5 py-3 text-right w-[12%]">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tasks.map((task) => (
                  <tr key={task.taskId} className="hover:bg-surface-2 transition-colors group">
                    {/* Mã & Tiêu đề */}
                    <td className="px-3.5 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="tabular-nums text-xs font-bold text-primary-solid">#{task.taskId}</span>
                        {task.hasFinanceAlert && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-bold bg-danger text-white animate-pulse"
                            title={task.financeIssueReason || 'Có khiếu nại dòng tiền'}
                          >
                            <AlertTriangle className="w-3 h-3" /> CẦN ĐỐI SOÁT
                          </span>
                        )}
                        {task.pingCount && task.pingCount > 1 ? (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-bold bg-rose-500/15 text-rose-600 border border-rose-500/30"
                            title={`Người dùng đã gửi nhắc nhở ${task.pingCount} lần`}
                          >
                            🔔 Nhắc {task.pingCount} lần
                          </span>
                        ) : null}
                        {task.activeTicketId && !task.hasFinanceAlert && (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-danger-soft text-danger"
                            title={`Có Ticket ${task.activeTicketCode || ''} (${task.activeTicketStatus || ''})`}
                          >
                            TICKET
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-text text-sm line-clamp-2 mt-0.5" title={task.taskTitle}>
                        {task.taskTitle}
                      </p>
                      {task.financeIssueReason && (
                        <p className="text-xs text-danger font-medium line-clamp-1 mt-0.5" title={task.financeIssueReason}>
                          ⚠️ {task.financeIssueReason}
                        </p>
                      )}
                      <p className="text-xs text-text-subtle mt-0.5">
                        Ngày tạo: {formatDateTime(task.createdAt)}
                      </p>
                    </td>

                    {/* Các bên tham gia */}
                    <td className="px-3 py-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="w-4 h-4 rounded-full bg-info-soft text-info flex items-center justify-center text-[10px] font-bold shrink-0">
                            H
                          </span>
                          <span className="font-medium text-text truncate max-w-[130px]" title={task.student?.fullName}>
                            {task.student?.fullName || 'Học viên'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="w-4 h-4 rounded-full bg-primary-soft text-primary-solid flex items-center justify-center text-[10px] font-bold shrink-0">
                            C
                          </span>
                          <span className="font-medium text-text truncate max-w-[130px]" title={task.mentor?.fullName}>
                            {task.mentor?.fullName || 'Cố vấn'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Quỹ Escrow: Thu & Đang giữ */}
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-text-subtle">Thu:</span>
                          <span className="font-bold text-success tabular-nums">+{formatVnd(task.totalCollected)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-text-subtle">Giữ:</span>
                          <span className="font-semibold text-info tabular-nums">{formatVnd(task.escrowHoldingAmount)}</span>
                        </div>
                        {task.totalTopUpAmount > 0 && (
                          <span className="block text-[11px] text-text-subtle">
                            Gồm +{formatVnd(task.totalTopUpAmount)}
                          </span>
                        )}
                        {task.lockedAmount > 0 && (
                          <span className="block text-[11px] font-medium text-danger">
                            Khóa: {formatVnd(task.lockedAmount)}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Chi trả & Hoàn tiền */}
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-text-subtle">Chi CV:</span>
                          <span className={`font-semibold tabular-nums ${task.totalPayout > 0 ? 'text-primary-solid' : 'text-text-muted'}`}>
                            {task.totalPayout > 0 ? `-${formatVnd(task.totalPayout)}` : '0 ₫'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-text-subtle">Hoàn HV:</span>
                          <span className={`font-semibold tabular-nums ${task.totalRefund > 0 ? 'text-warning' : 'text-text-muted'}`}>
                            {task.totalRefund > 0 ? `-${formatVnd(task.totalRefund)}` : '0 ₫'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Trạng thái Task & Quyết toán */}
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        {renderTaskStatusBadge(task.taskStatus)}
                        {renderSettlementBadge(task.settlementStatus)}
                      </div>
                    </td>

                    {/* Thao tác */}
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant={task.hasFinanceAlert ? 'primary' : 'secondary'}
                        onClick={() => handleOpenDetail(task.taskId)}
                        className={`gap-1.5 text-xs font-semibold transition shadow-2xs ${
                          task.hasFinanceAlert
                            ? 'bg-danger text-white hover:bg-danger/90 border-danger cursor-pointer'
                            : 'bg-surface hover:bg-primary-soft hover:text-primary-solid hover:border-orange-300 text-text-muted border border-border cursor-pointer'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {task.hasFinanceAlert ? 'Đối soát ngay' : 'Xem Sổ quỹ'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-border flex items-center justify-between">
            <p className="text-xs text-text-subtle">
              Hiển thị <strong className="text-text">{tasks.length}</strong> trên tổng số{' '}
              <strong className="text-text">{totalElements}</strong> nhiệm vụ
            </p>
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={(newPage) => setPage(newPage)}
            />
          </div>
        )}
      </div>

      {/* Modal Xem Chi Tiết Sổ Quỹ & Các bên liên quan */}
      <AdminTaskLedgerDetailModal
        taskId={selectedTaskId}
        isOpen={isModalOpen}
        onClose={handleCloseModal}
      />
    </div>
  )
}
