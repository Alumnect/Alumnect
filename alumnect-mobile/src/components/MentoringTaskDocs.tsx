import React, { useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Txt } from '@/components/ui'
import { SectionCard } from '@/components/DetailBits'
import { ActionSheet } from '@/components/ActionSheet'
import { DocumentViewerModal, type DocumentPreviewItem } from '@/components/DocumentViewerModal'
import { FileText, Link2, Paperclip, Plus } from '@/components/icons'
import { taskApi } from '@/api/mentoringTask'
import type { CreateTaskDocumentPayload } from '@/api/mentoringTask'
import { useMentoringTheme } from '@/theme/mentoringTheme'
import { toast, errMsg } from '@/lib/toast'
import { inferMimeType, uploadFile } from '@/lib/upload'

const MAX_BYTES = 50 * 1024 * 1024
const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
const fmtSize = (n?: number | null) => (!n ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const isHttpUrl = (v: string) => /^https?:\/\/\S+$/i.test(v.trim())

const docsKey = (taskId: number) => ['mentoring-task-docs', taskId] as const

function DocRow({
  icon,
  title,
  meta,
  actionLabel = 'Xem',
  onPress,
}: {
  icon: React.ReactNode
  title: string
  meta?: string
  actionLabel?: string
  onPress: () => void
}) {
  const { colors } = useMentoringTheme()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surface : colors.card, marginBottom: 8 })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Txt size={14} weight="700" numberOfLines={2} style={{ color: colors.text }}>{title}</Txt>
        {meta ? <Txt size={11} numberOfLines={1} style={{ color: colors.textTertiary, marginTop: 2 }}>{meta}</Txt> : null}
      </View>
      <Txt size={12} weight="700" style={{ color: colors.textSecondary }}>{actionLabel}</Txt>
    </Pressable>
  )
}

/** Mục "Tài liệu" của Không gian Nhiệm vụ: file đính kèm yêu cầu gốc + tài liệu task (thêm link / tải file, không xóa). */
export function TaskDocsSection({ taskId, closed }: { taskId: number; closed: boolean }) {
  const { colors, viridian } = useMentoringTheme()
  const qc = useQueryClient()
  const docs = useQuery({ queryKey: docsKey(taskId), queryFn: () => taskApi.documents(taskId), enabled: taskId > 0 })
  const initial = useQuery({ queryKey: ['mentoring-task-request-attachments', taskId], queryFn: () => taskApi.requestAttachments(taskId), enabled: taskId > 0 })
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [previewDoc, setPreviewDoc] = useState<DocumentPreviewItem | null>(null)

  const openDoc = (item: DocumentPreviewItem) => {
    const isMeetOrZoom = /meet\.google\.com|zoom\.us/i.test(item.url)
    if (item.docType === 'LINK' && isMeetOrZoom) {
      Linking.openURL(item.url).catch(() => toast.error('Không mở được liên kết.'))
      return
    }
    setPreviewDoc(item)
  }

  const create = useMutation({
    mutationFn: (p: CreateTaskDocumentPayload) => taskApi.createDocument(taskId, p),
    onSuccess: () => void qc.invalidateQueries({ queryKey: docsKey(taskId) }),
  })

  const saveLink = () => {
    setLinkError(null)
    if (!linkTitle.trim()) return setLinkError('Vui lòng nhập tiêu đề tài liệu.')
    if (!isHttpUrl(linkUrl)) return setLinkError('Đường dẫn phải bắt đầu bằng http:// hoặc https://.')
    create.mutate(
      { docType: 'LINK', title: linkTitle.trim(), fileUrl: linkUrl.trim() },
      {
        onSuccess: () => {
          toast.success('Đã thêm link tài liệu.')
          setLinkOpen(false)
          setLinkTitle('')
          setLinkUrl('')
        },
        onError: (e) => setLinkError(errMsg(e, 'Không thể lưu tài liệu.')),
      },
    )
  }

  const pickFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true, type: '*/*' })
    if (picked.canceled || !picked.assets[0]) return
    const f = picked.assets[0]
    if (f.size != null && (f.size <= 0 || f.size > MAX_BYTES)) return toast.error('Tệp phải lớn hơn 0 và không quá 50 MB.')
    setUploading(f.name)
    try {
      const up = await uploadFile({ uri: f.uri, name: f.name, mimeType: f.mimeType, size: f.size }, 'mentoring_task_documents')
      try {
        await create.mutateAsync({ docType: 'FILE', title: up.fileName, fileUrl: up.url, fileName: up.fileName, fileSize: up.fileSize, fileType: inferMimeType(up.fileName, f.mimeType) })
        toast.success('Đã tải tài liệu lên.')
      } catch (e) {
        toast.error(`Không thể lưu tài liệu: ${errMsg(e)}`)
      }
    } catch (e) {
      toast.error(`Tải file thất bại: ${errMsg(e)}`)
    } finally {
      setUploading(null)
    }
  }

  const list = docs.data ?? []
  const first = initial.data ?? []
  const head = (t: string) => <Txt size={11} weight="800" style={{ color: colors.textTertiary, textTransform: 'uppercase', marginBottom: 8 }}>{t}</Txt>

  return (
    <SectionCard title={`Tài liệu (${list.length + first.length})`} icon={<FileText size={18} color={viridian} weight="bold" />}>
      {head('Từ yêu cầu ban đầu')}
      {first.length === 0 ? (
        <Txt size={12} style={{ color: colors.textTertiary, marginBottom: 14 }}>Yêu cầu ban đầu không có tệp đính kèm.</Txt>
      ) : (
        first.map((a) => (
          <DocRow
            key={`a${a.id}`}
            icon={<Paperclip size={18} color={viridian} />}
            title={a.fileName}
            meta={fmtSize(a.fileSize)}
            actionLabel="Xem"
            onPress={() => openDoc({ url: a.fileUrl, title: a.fileName, fileName: a.fileName, fileSize: a.fileSize, docType: 'FILE' })}
          />
        ))
      )}

      <View style={{ marginTop: 6 }}>{head('Tài liệu của task')}</View>
      {!closed ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <Button size="sm" title="Tải file" variant="brand" icon={<Plus size={16} />} loading={!!uploading} onPress={() => void pickFile()} style={{ flex: 1 }} />
          <Button size="sm" title="Thêm link" variant="outline" icon={<Link2 size={16} />} onPress={() => setLinkOpen(true)} style={{ flex: 1 }} />
        </View>
      ) : null}
      {uploading ? <Txt size={12} style={{ color: colors.textSecondary, marginBottom: 8 }}>{`Đang tải lên ${uploading}…`}</Txt> : null}
      {docs.isLoading ? (
        <Txt size={13} style={{ color: colors.textSecondary }}>Đang tải…</Txt>
      ) : docs.isError ? (
        <Txt size={13} style={{ color: colors.textSecondary }}>Không thể tải dữ liệu.</Txt>
      ) : list.length === 0 ? (
        <Txt size={12} style={{ color: colors.textTertiary }}>{closed ? 'Chưa có tài liệu nào.' : 'Chưa có tài liệu nào. Hãy tải file hoặc thêm link làm việc.'}</Txt>
      ) : (
        list.map((d) => (
          <DocRow
            key={d.id}
            icon={d.docType === 'LINK' ? <Link2 size={18} color={viridian} /> : <FileText size={18} color={viridian} />}
            title={d.title}
            meta={`${d.uploaderName} · ${fmtDateTime(d.createdAt)}${d.fileSize ? ` · ${fmtSize(d.fileSize)}` : ''}`}
            actionLabel={d.docType === 'LINK' ? 'Mở' : 'Xem'}
            onPress={() =>
              openDoc({
                url: d.fileUrl,
                title: d.title,
                fileName: d.fileName,
                fileType: d.fileType,
                fileSize: d.fileSize,
                docType: d.docType,
              })
            }
          />
        ))
      )}

      <DocumentViewerModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />

      <ActionSheet visible={linkOpen} onClose={() => setLinkOpen(false)} title="Thêm link tài liệu">
        <Input label="Tiêu đề" value={linkTitle} onChangeText={setLinkTitle} maxLength={200} />
        <Input label="Đường dẫn (https://...)" value={linkUrl} onChangeText={setLinkUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        {linkError ? <Txt size={12} weight="600" style={{ color: '#DC2626', marginBottom: 10 }}>{linkError}</Txt> : null}
        <Button title="Lưu" variant="brand" loading={create.isPending} onPress={saveLink} />
      </ActionSheet>
    </SectionCard>
  )
}
