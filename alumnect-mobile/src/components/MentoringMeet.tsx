import React, { useMemo, useState } from 'react'
import { Linking, Share, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as WebBrowser from 'expo-web-browser'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Tag, Txt } from '@/components/ui'
import type { Tone } from '@/components/ui'
import { SectionCard } from '@/components/DetailBits'
import { ActionSheet } from '@/components/ActionSheet'
import { ConfirmSheet } from '@/components/ConfirmSheet'
import { DateField } from '@/components/DateField'
import { Check, Copy, Info, Plus, Users, Video, XCircle } from '@/components/icons'
import { isMeetJoinable, sortMeetSessions, taskApi } from '@/api/mentoringTask'
import type { GoogleMeetStatus, MeetAttendanceResult, MeetAttendanceStatus, MeetMatchMethod, MeetSession, MeetSessionStatus } from '@/api/mentoringTask'
import { useMentoringTheme } from '@/theme/mentoringTheme'
import { toast, errMsg } from '@/lib/toast'

const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : ''

const SESSION_LABEL: Record<MeetSessionStatus, string> = { SCHEDULED: 'Đã lên lịch', IN_PROGRESS: 'Đang diễn ra', COMPLETED: 'Đã kết thúc', CANCELLED: 'Đã hủy' }
const SESSION_TONE: Record<MeetSessionStatus, Tone> = { SCHEDULED: 'info', IN_PROGRESS: 'success', COMPLETED: 'neutral', CANCELLED: 'danger' }
const ATT_LABEL: Record<MeetAttendanceStatus, string> = { VERIFIED_PASS: 'Đủ giờ', LOW_ATTENDANCE_WARNING: 'Tham gia thấp', NO_SHOW: 'Vắng mặt', PENDING_CHECK: 'Chờ đối soát' }
const ATT_TONE: Record<MeetAttendanceStatus, Tone> = { VERIFIED_PASS: 'success', LOW_ATTENDANCE_WARNING: 'warning', NO_SHOW: 'danger', PENDING_CHECK: 'neutral' }
const ATT_COLOR: Record<MeetAttendanceStatus, string> = { VERIFIED_PASS: '#16A34A', LOW_ATTENDANCE_WARNING: '#D97706', NO_SHOW: '#DC2626', PENDING_CHECK: '#94A3B8' }
const MATCH_NOTE: Record<string, string> = {
  GOOGLE_ID: 'Độ tin cậy cao: đối chiếu theo tài khoản Google.',
  DISPLAY_NAME: 'Độ tin cậy thấp: đối chiếu theo tên hiển thị, chỉ mang tính tham khảo.',
  ANONYMOUS_FALLBACK: 'Độ tin cậy thấp: người tham gia ẩn danh, chỉ mang tính tham khảo.',
}
const ROLE_LABEL: Record<string, string> = { MENTOR: 'Mentor', MENTEE: 'Học viên', OTHER: 'Khác' }

const googleStatusKey = ['google-meet-status'] as const
const meetSessionsKey = (taskId: number) => ['mentoring-meet-sessions', taskId] as const

function MatchNote({ method }: { method?: MeetMatchMethod | null }) {
  const { colors } = useMentoringTheme()
  if (!method || method === 'NONE') return null
  const low = method === 'DISPLAY_NAME' || method === 'ANONYMOUS_FALLBACK'
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
      <Info size={14} color={low ? '#D97706' : colors.textTertiary} />
      <Txt size={12} style={{ flex: 1, color: low ? '#D97706' : colors.textTertiary }}>{MATCH_NOTE[method]}</Txt>
    </View>
  )
}

function useGoogleMeetStatus(enabled = true) {
  return useQuery({ queryKey: googleStatusKey, queryFn: taskApi.meetStatus, enabled, retry: false })
}

/** Mở trang cấp quyền Google trong trình duyệt; BE redirect về web sau đó nên làm mới trạng thái khi trình duyệt đóng. */
function useConnectGoogleMeet() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { url } = await taskApi.meetAuthUrl()
      if (!url) throw new Error('Không lấy được đường dẫn liên kết Google.')
      await WebBrowser.openBrowserAsync(url)
      return qc.fetchQuery<GoogleMeetStatus>({ queryKey: googleStatusKey, queryFn: taskApi.meetStatus, staleTime: 0 })
    },
    onSuccess: (st) => {
      void qc.invalidateQueries({ queryKey: googleStatusKey })
      if (st.connected) toast.success('Đã liên kết tài khoản Google thành công.')
    },
    onError: (e) => toast.error(errMsg(e, 'Liên kết Google không thành công. Vui lòng thử lại.')),
  })
}

/* ------------------------------ Tạo phòng ------------------------------ */

function CreateMeetSheet({ onClose, taskId, taskTitle }: { onClose: () => void; taskId: number; taskTitle: string }) {
  const { colors } = useMentoringTheme()
  const qc = useQueryClient()
  const status = useGoogleMeetStatus()
  const connect = useConnectGoogleMeet()
  const firstLine = taskTitle.split('\n').map((x) => x.trim()).find(Boolean) ?? taskTitle
  const [title, setTitle] = useState(`Buổi kèm — ${firstLine}`.slice(0, 200))
  const [start, setStart] = useState(() => {
    const d = new Date()
    d.setHours(d.getHours() + 1, 0, 0, 0)
    return d.toISOString()
  })
  const [duration, setDuration] = useState('60')
  const [error, setError] = useState<string | null>(null)
  const g = status.data
  const needConnect = !status.isLoading && !!g && (!g.configured || !g.connected)

  const create = useMutation({
    mutationFn: () => taskApi.createMeet(taskId, { title: title.trim(), scheduledStartTime: new Date(start).toISOString(), scheduledDurationMinutes: Number(duration) }),
    onSuccess: () => {
      toast.success('Đã tạo phòng Meet. Link đã được gửi vào chat của Task.')
      void qc.invalidateQueries({ queryKey: meetSessionsKey(taskId) })
      void qc.invalidateQueries({ queryKey: ['conversations'] })
      onClose()
    },
    onError: (e) => setError(errMsg(e, 'Không thể tạo phòng Meet. Vui lòng thử lại.')),
  })

  const submit = () => {
    setError(null)
    const mins = Number(duration)
    if (!title.trim()) return setError('Vui lòng nhập tiêu đề buổi họp.')
    if (!start || Number.isNaN(new Date(start).getTime())) return setError('Vui lòng chọn thời gian bắt đầu hợp lệ.')
    if (!Number.isInteger(mins) || mins < 15 || mins > 480) return setError('Thời lượng phải là số nguyên từ 15 đến 480 phút.')
    create.mutate()
  }

  return (
    <ActionSheet visible onClose={onClose} title="Tạo phòng Google Meet">
      {needConnect ? (
        <View style={{ gap: 12 }}>
          <Txt size={14} style={{ color: colors.text }}>
            {!g?.configured ? 'Hệ thống chưa cấu hình tích hợp Google Meet. Vui lòng liên hệ quản trị viên.' : 'Bạn cần liên kết tài khoản Google trước khi tạo phòng Meet.'}
          </Txt>
          {g?.configured ? <Button title="Liên kết Google" icon={<Video size={18} />} loading={connect.isPending} onPress={() => connect.mutate()} /> : null}
        </View>
      ) : (
        <View>
          <Input label="Tiêu đề buổi họp" value={title} onChangeText={setTitle} maxLength={200} />
          <DateField label="Thời gian bắt đầu" value={start} onChange={setStart} />
          <Input label="Thời lượng (phút, 15–480)" value={duration} onChangeText={(v) => setDuration(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} />
          <Txt size={12} style={{ color: colors.textTertiary, marginBottom: 10 }}>
            Phòng Meet được tạo bằng tài khoản Google của bạn. Hệ thống sẽ gửi link vào chat của Task và đối soát điểm danh sau buổi họp.
          </Txt>
          {error ? <Txt size={12} weight="600" style={{ color: '#DC2626', marginBottom: 10 }}>{error}</Txt> : null}
          <Button title="Tạo phòng" icon={<Video size={18} />} loading={create.isPending || status.isLoading} onPress={submit} />
        </View>
      )}
    </ActionSheet>
  )
}

/* ------------------------------ Thẻ buổi họp ------------------------------ */

async function copyLink(url: string) {
  try {
    await Clipboard.setStringAsync(url)
    toast.success('Đã sao chép link.')
  } catch {
    try {
      await Share.share({ message: url })
    } catch {
      toast.error('Không thể sao chép link.')
    }
  }
}

const openMeet = (url: string) => {
  Linking.openURL(url).catch(() => toast.error('Không mở được link Google Meet.'))
}

function MeetSessionCard({ session, taskId, result, onResult }: { session: MeetSession; taskId: number; result?: MeetAttendanceResult; onResult: (id: number, r: MeetAttendanceResult) => void }) {
  const { colors, viridian, isDark } = useMentoringTheme()
  const qc = useQueryClient()
  const start = new Date(session.scheduledStartTime)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [checkError, setCheckError] = useState<string | null>(null)
  const joinable = isMeetJoinable(session)
  const hasAttendance = session.attendanceStatus !== 'PENDING_CHECK' || !!session.checkedAt
  const ratio = Math.max(0, Math.min(100, session.attendanceRatio ?? 0))

  const cancel = useMutation({
    mutationFn: () => taskApi.cancelMeet(session.id),
    onSuccess: () => {
      setConfirmCancel(false)
      toast.success('Đã hủy buổi họp.')
      void qc.invalidateQueries({ queryKey: meetSessionsKey(taskId) })
    },
    onError: (e) => {
      setConfirmCancel(false)
      toast.error(errMsg(e, 'Không thể hủy buổi họp.'))
    },
  })
  const check = useMutation({
    mutationFn: () => taskApi.checkMeet(session.id),
    onSuccess: (r) => {
      onResult(session.id, r)
      void qc.invalidateQueries({ queryKey: meetSessionsKey(taskId) })
    },
    onError: (e) => setCheckError(errMsg(e, 'Không thể đối soát điểm danh. Vui lòng thử lại sau.')),
  })

  return (
    <View style={{ borderRadius: 16, borderWidth: 1, borderColor: joinable ? viridian : colors.border, backgroundColor: colors.card, padding: 12, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 54, borderRadius: 14, paddingVertical: 8, alignItems: 'center', backgroundColor: joinable ? (isDark ? '#2E1C10' : '#FDF0E7') : colors.surface }}>
          <Txt size={11} weight="800" style={{ color: joinable ? viridian : colors.textTertiary, textTransform: 'uppercase' }}>{`Th ${start.getMonth() + 1}`}</Txt>
          <Txt size={22} weight="800" style={{ color: joinable ? viridian : colors.text, lineHeight: 26 }}>{String(start.getDate())}</Txt>
          <Txt size={11} weight="700" style={{ color: colors.textSecondary }}>{start.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</Txt>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Txt size={15} weight="800" numberOfLines={2} style={{ color: colors.text }}>{session.title}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Tag label={SESSION_LABEL[session.status] ?? session.status} tone={SESSION_TONE[session.status] ?? 'neutral'} />
            <Txt size={12} style={{ color: colors.textSecondary }}>{`${session.scheduledDurationMinutes} phút${session.meetingCode ? ` · ${session.meetingCode}` : ''}`}</Txt>
          </View>
        </View>
      </View>

      {joinable ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Button title="Tham gia Meet" variant="brand" icon={<Video size={18} />} onPress={() => openMeet(session.meetingUri)} style={{ flexGrow: 1 }} />
          <Button title="Sao chép" variant="outline" icon={<Copy size={16} />} onPress={() => void copyLink(session.meetingUri)} />
          {session.canCancel ? <Button title="Hủy buổi" variant="ghost" textColor="#DC2626" icon={<XCircle size={16} />} onPress={() => setConfirmCancel(true)} /> : null}
        </View>
      ) : null}

      {hasAttendance && session.status !== 'CANCELLED' ? (
        <View style={{ marginTop: 12, borderRadius: 12, backgroundColor: colors.surface, padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Txt size={11} weight="800" style={{ color: colors.textTertiary, textTransform: 'uppercase', flex: 1 }}>Kết quả đối soát điểm danh</Txt>
            <Tag label={ATT_LABEL[session.attendanceStatus] ?? session.attendanceStatus} tone={ATT_TONE[session.attendanceStatus] ?? 'neutral'} />
          </View>
          {session.attendanceRatio != null ? (
            <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden' }}>
              <View style={{ height: 10, width: `${Math.round(ratio)}%`, backgroundColor: ATT_COLOR[session.attendanceStatus] }} />
            </View>
          ) : null}
          <Txt size={12} style={{ color: colors.text }}>
            {`Học viên ${session.menteeAttendedMinutes ?? 0} phút / Mentor ${session.mentorAttendedMinutes ?? 0} phút trên ${session.scheduledDurationMinutes} phút dự kiến`}
            {session.attendanceRatio != null ? ` (${Math.round(ratio)}%)` : ''}
          </Txt>
          {session.attendanceWarningNote ? (
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
              <Info size={14} color="#D97706" />
              <Txt size={12} style={{ flex: 1, color: '#D97706' }}>{session.attendanceWarningNote}</Txt>
            </View>
          ) : null}
          <MatchNote method={session.attendanceMatchMethod} />
          {session.checkedAt ? <Txt size={11} style={{ color: colors.textTertiary }}>{`Đối soát lúc ${fmtDateTime(session.checkedAt)}`}</Txt> : null}
        </View>
      ) : null}

      {session.canCheckAttendance ? (
        <View style={{ marginTop: 12 }}>
          <Button size="sm" title={check.isPending ? 'Đang đối soát…' : 'Đối soát điểm danh'} variant="outline" loading={check.isPending} onPress={() => { setCheckError(null); check.mutate() }} />
          {checkError ? <Txt size={12} weight="600" style={{ color: '#DC2626', marginTop: 8 }}>{checkError}</Txt> : null}
        </View>
      ) : null}

      {result ? (
        <View style={{ marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6 }}>
          {result.message ? <Txt size={12} style={{ color: colors.textSecondary }}>{result.message}</Txt> : null}
          {(result.participants ?? []).map((p, i) => (
            <View key={`${p.displayName}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Users size={14} color={colors.textTertiary} />
              <Txt size={12} weight="700" numberOfLines={1} style={{ flex: 1, color: colors.text }}>{p.displayName}</Txt>
              <Tag label={ROLE_LABEL[p.role] ?? p.role} />
              <Txt size={12} weight="800" style={{ color: colors.text }}>{`${p.minutes} phút`}</Txt>
            </View>
          ))}
        </View>
      ) : null}

      <ConfirmSheet
        visible={confirmCancel}
        title="Hủy buổi họp?"
        message={`Buổi họp "${session.title}" sẽ bị hủy và link Meet không còn được dùng cho Task này.`}
        confirmLabel="Hủy buổi"
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
        onClose={() => setConfirmCancel(false)}
      />
    </View>
  )
}

/* ------------------------------ Mục "Buổi họp Meet" ------------------------------ */

export function TaskMeetSection({ taskId, taskTitle, isMentor, closed, workingMode }: { taskId: number; taskTitle: string; isMentor: boolean; closed: boolean; workingMode?: string | null }) {
  const { colors, viridian } = useMentoringTheme()
  const q = useQuery({ queryKey: meetSessionsKey(taskId), queryFn: () => taskApi.meetSessions(taskId), enabled: taskId > 0, retry: false })
  const [createOpen, setCreateOpen] = useState(false)
  const [results, setResults] = useState<Record<number, MeetAttendanceResult>>({})
  const sessions = useMemo(() => sortMeetSessions(q.data ?? []), [q.data])
  const offline = workingMode === 'OFFLINE'
  const canCreate = isMentor && !closed && !offline

  return (
    <SectionCard
      title={`Buổi họp Meet${sessions.length ? ` (${sessions.length})` : ''}`}
      icon={<Video size={18} color={viridian} weight="bold" />}
      right={canCreate ? <Button size="sm" title="Tạo phòng Meet" variant="brand" icon={<Plus size={15} />} onPress={() => setCreateOpen(true)} /> : undefined}
    >
      {isMentor && offline ? (
        <View style={{ flexDirection: 'row', gap: 8, backgroundColor: colors.surface, borderRadius: 14, padding: 12, marginBottom: 10 }}>
          <Info size={16} color={colors.textSecondary} />
          <Txt size={12} style={{ flex: 1, color: colors.textSecondary }}>Task này làm việc Offline nên không thể tạo phòng Meet.</Txt>
        </View>
      ) : null}
      {isMentor && closed && !offline ? (
        <View style={{ flexDirection: 'row', gap: 8, backgroundColor: colors.surface, borderRadius: 14, padding: 12, marginBottom: 10 }}>
          <Info size={16} color={colors.textSecondary} />
          <Txt size={12} style={{ flex: 1, color: colors.textSecondary }}>Task đã đóng nên không thể tạo thêm phòng Meet.</Txt>
        </View>
      ) : null}
      {q.isLoading ? (
        <Txt size={13} style={{ color: colors.textSecondary }}>Đang tải…</Txt>
      ) : q.isError ? (
        <Txt size={13} style={{ color: colors.textSecondary }}>{errMsg(q.error, 'Không tải được danh sách buổi họp.')}</Txt>
      ) : sessions.length === 0 ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: 14, padding: 16, alignItems: 'center' }}>
          <Txt size={14} weight="800" style={{ color: colors.text }}>Chưa có buổi họp nào</Txt>
          <Txt size={12} style={{ color: colors.textTertiary, marginTop: 4, textAlign: 'center' }}>
            {canCreate ? 'Nhấn "Tạo phòng Meet" để lên lịch buổi kèm trực tuyến với học viên. Sau buổi họp, bạn có thể đối soát điểm danh để làm căn cứ khi có tranh chấp.' : 'Khi Mentor lên lịch buổi họp, link tham gia Google Meet sẽ hiện ở đây.'}
          </Txt>
        </View>
      ) : (
        sessions.map((s) => <MeetSessionCard key={s.id} session={s} taskId={taskId} result={results[s.id]} onResult={(id, r) => setResults((p) => ({ ...p, [id]: r }))} />)
      )}
      {createOpen ? <CreateMeetSheet onClose={() => setCreateOpen(false)} taskId={taskId} taskTitle={taskTitle} /> : null}
    </SectionCard>
  )
}

/* ------------------------------ Thẻ Liên kết Google (màn Mentor) ------------------------------ */

export function GoogleMeetCard({ canConnect }: { canConnect: boolean }) {
  const { colors, viridian, isDark } = useMentoringTheme()
  const qc = useQueryClient()
  const status = useGoogleMeetStatus()
  const connect = useConnectGoogleMeet()
  const [confirm, setConfirm] = useState(false)
  const disconnect = useMutation({
    mutationFn: taskApi.meetDisconnect,
    onSuccess: () => {
      setConfirm(false)
      toast.success('Đã ngắt liên kết tài khoản Google.')
      void qc.invalidateQueries({ queryKey: googleStatusKey })
    },
    onError: (e) => {
      setConfirm(false)
      toast.error(errMsg(e, 'Không thể ngắt liên kết Google. Vui lòng thử lại.'))
    },
  })
  const g = status.data
  return (
    <View style={{ borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 16, marginTop: 14 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? '#2E1C10' : '#FDF0E7' }}>
          <Video size={22} color={viridian} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt weight="800" size={16} style={{ color: colors.text }}>Liên kết Google Meet</Txt>
          <Txt size={13} style={{ color: colors.textSecondary, marginTop: 2, lineHeight: 19 }}>
            Liên kết tài khoản Google để tạo phòng Google Meet cho buổi kèm và đối soát điểm danh ngay trong Không gian Nhiệm vụ.
          </Txt>
        </View>
      </View>
      <View style={{ marginTop: 12 }}>
        {status.isLoading ? (
          <Txt size={13} style={{ color: colors.textSecondary }}>Đang tải…</Txt>
        ) : status.isError ? (
          <Txt size={13} style={{ color: '#DC2626' }}>Không tải được trạng thái liên kết Google Meet.</Txt>
        ) : g && !g.configured ? (
          <Txt size={13} style={{ color: '#D97706' }}>Hệ thống chưa cấu hình tích hợp Google Meet. Vui lòng liên hệ quản trị viên.</Txt>
        ) : g?.connected ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Check size={18} color="#16A34A" />
              <View style={{ flex: 1 }}>
                <Txt size={14} weight="700" style={{ color: colors.text }}>Đã liên kết tài khoản Google</Txt>
                {g.email ? <Txt size={12} style={{ color: colors.textSecondary }}>{g.email}</Txt> : null}
                {g.connectedAt ? <Txt size={12} style={{ color: colors.textTertiary }}>{`Liên kết lúc ${fmtDateTime(g.connectedAt)}`}</Txt> : null}
              </View>
            </View>
            <Button title="Ngắt liên kết" variant="outline" textColor="#DC2626" onPress={() => setConfirm(true)} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Txt size={13} style={{ color: colors.textSecondary }}>
              {canConnect ? 'Bạn chưa liên kết tài khoản Google. Hãy liên kết để có thể tạo phòng Meet cho các Task.' : 'Hồ sơ Mentor của bạn cần ở trạng thái hoạt động mới liên kết được Google.'}
            </Txt>
            {canConnect ? <Button title="Liên kết Google" variant="brand" icon={<Video size={18} />} loading={connect.isPending} onPress={() => connect.mutate()} /> : null}
          </View>
        )}
      </View>
      <ConfirmSheet
        visible={confirm}
        title="Ngắt liên kết Google?"
        message="Sau khi ngắt liên kết, bạn sẽ không thể tạo phòng Meet mới hoặc đối soát điểm danh cho đến khi liên kết lại. Các buổi họp đã tạo vẫn được giữ nguyên."
        confirmLabel="Ngắt liên kết"
        loading={disconnect.isPending}
        onConfirm={() => disconnect.mutate()}
        onClose={() => setConfirm(false)}
      />
    </View>
  )
}
