import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { CheckCircle2, Link2Off, Loader2, Video, AlertTriangle } from 'lucide-react'
import { Button, ConfirmModal, toast } from '@/components/ui'
import { cn } from '@/lib/utils'
import {
  TASK_QUERY_KEYS,
  useConnectGoogleMeet,
  useDisconnectGoogleMeet,
  useGoogleMeetStatus,
} from '../hooks/useMentoringTasks'

/**
 * Khối "Liên kết Google Meet" trên trang trạng thái Mentor.
 * Mentor liên kết tài khoản Google để tạo phòng Meet và đối soát điểm danh trong Mentoring Workspace.
 * Sau OAuth, BE redirect về trang này với ?googleMeet=connected|error&reason=...
 */
export function MentorGoogleMeetCard({ canConnect = true }: { canConnect?: boolean }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: status, isLoading, isError, error } = useGoogleMeetStatus()
  const connect = useConnectGoogleMeet()
  const disconnect = useDisconnectGoogleMeet()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const handledRef = useRef(false)

  // Xử lý kết quả OAuth quay về qua query string rồi dọn khỏi URL
  useEffect(() => {
    const result = searchParams.get('googleMeet')
    if (!result || handledRef.current) return
    handledRef.current = true
    if (result === 'connected') {
      qc.invalidateQueries({ queryKey: TASK_QUERY_KEYS.googleMeet() })
      qc.fetchQuery({ queryKey: TASK_QUERY_KEYS.googleMeet() }).then((st) => {
        if ((st as { connected?: boolean } | undefined)?.connected) toast.success(t('mentoring.meetConnectedToast'))
      }).catch(() => undefined)
    } else {
      const reason = searchParams.get('reason')
      toast.error(reason ? t(`mentoring.meetConnectReason_${reason}`, { defaultValue: t('mentoring.meetConnectErrorReason', { reason }) }) : t('mentoring.meetConnectError'))
    }
    const next = new URLSearchParams(searchParams)
    next.delete('googleMeet')
    next.delete('reason')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, qc, t])

  const handleConnect = () => {
    connect.mutate(undefined, {
      onError: (e) => toast.error(e.message || t('mentoring.meetConnectError')),
    })
  }

  const handleDisconnect = () => {
    disconnect.mutate(undefined, {
      onSuccess: () => {
        setConfirmOpen(false)
        toast.success(t('mentoring.meetDisconnectedToast'))
      },
      onError: (e) => {
        setConfirmOpen(false)
        toast.error(e.message || t('mentoring.meetDisconnectError'))
      },
    })
  }

  const connectedAt = (() => {
    if (!status?.connectedAt) return ''
    try {
      return format(new Date(status.connectedAt), 'dd/MM/yyyy HH:mm')
    } catch {
      return status.connectedAt
    }
  })()

  return (
    <section className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-solid">
            <Video className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-text">{t('mentoring.meetCardTitle')}</h3>
            <p className="mt-1 text-sm leading-relaxed text-text-muted">{t('mentoring.meetCardDesc')}</p>
          </div>
        </div>

        {status?.configured && !status.connected && canConnect && (
          <Button
            onClick={handleConnect}
            disabled={connect.isPending}
            leftIcon={connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
          >
            {t('mentoring.meetConnectBtn')}
          </Button>
        )}
        {status?.connected && (
          <Button
            variant="outline"
            onClick={() => setConfirmOpen(true)}
            disabled={disconnect.isPending}
            leftIcon={<Link2Off className="h-4 w-4" />}
          >
            {t('mentoring.meetDisconnectBtn')}
          </Button>
        )}
      </div>

      <div className="mt-5">
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('common.loading')}
          </p>
        ) : isError || !status ? (
          <p className="rounded-2xl bg-surface-2 p-3 text-sm text-text-muted">
            {error?.message || t('mentoring.meetStatusLoadError')}
          </p>
        ) : !status.configured ? (
          <p className="flex items-start gap-2 rounded-2xl border border-warning-border bg-warning-soft p-3 text-sm text-text">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            {t('mentoring.meetNotConfigured')}
          </p>
        ) : status.connected ? (
          <div className={cn('flex items-start gap-2 rounded-2xl border border-success-border bg-success-soft p-3 text-sm')}>
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <div className="min-w-0">
              <p className="font-semibold text-text">{t('mentoring.meetConnectedState')}</p>
              {status.email && <p className="break-all text-text-muted">{status.email}</p>}
              {connectedAt && <p className="text-xs text-text-subtle">{t('mentoring.meetConnectedAt', { time: connectedAt })}</p>}
            </div>
          </div>
        ) : (
          <p className="rounded-2xl bg-surface-2 p-3 text-sm text-text-muted">
            {canConnect ? t('mentoring.meetNotConnectedState') : t('mentoring.meetNeedActiveMentor')}
          </p>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDisconnect}
        isLoading={disconnect.isPending}
        title={t('mentoring.meetDisconnectConfirmTitle')}
        message={t('mentoring.meetDisconnectConfirmDesc')}
        confirmText={t('mentoring.meetDisconnectBtn')}
        variant="warning"
      />
    </section>
  )
}
