import React, { useMemo, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StatusBar, StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import { WebView as RNWebView } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as WebBrowser from 'expo-web-browser'
import { CornersOut, FileText, X } from '@/components/icons'
import { Button, Txt } from './ui'
import { isVideoUrl } from '@/lib/upload'

const WebView = RNWebView as unknown as React.ComponentType<any>

export interface DocumentPreviewItem {
  url: string
  title: string
  fileName?: string | null
  fileType?: string | null
  fileSize?: number | null
  docType?: 'FILE' | 'LINK' | string
}

type PreviewKind = 'IMAGE' | 'VIDEO' | 'PDF' | 'OFFICE' | 'TEXT' | 'WEB'

function getExtension(nameOrUrl: string): string {
  const clean = nameOrUrl.split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot).toLowerCase() : ''
}

function detectPreviewKind(item: DocumentPreviewItem): PreviewKind {
  const mime = (item.fileType || '').toLowerCase()
  const ext = getExtension(item.fileName || item.title || '') || getExtension(item.url)

  if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tiff'].includes(ext)) {
    return 'IMAGE'
  }
  if (mime.startsWith('video/') || isVideoUrl(item.url) || ['.mp4', '.mov', '.avi', '.webm', '.mkv'].includes(ext)) {
    return 'VIDEO'
  }
  if (mime === 'application/pdf' || ext === '.pdf') {
    return 'PDF'
  }
  if (
    mime.includes('word') ||
    mime.includes('officedocument') ||
    mime.includes('msword') ||
    ['.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx'].includes(ext)
  ) {
    return 'OFFICE'
  }
  if (mime.startsWith('text/') || ['.txt', '.md', '.csv', '.json'].includes(ext)) {
    return 'TEXT'
  }
  return 'WEB'
}

function videoPlayerHtml(url: string) {
  const safe = url.replace(/"/g, '&quot;')
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:100%;height:100%;background:#090d16;overflow:hidden;display:flex;align-items:center;justify-content:center}video{width:100%;height:100%;object-fit:contain;background:#090d16}</style></head><body><video src="${safe}" controls autoplay playsinline webkit-playsinline></video></body></html>`
}

const fmtSize = (n?: number | null) =>
  !n ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`

/**
 * Giao diện xem trước tài liệu trực tiếp trong app (Ảnh, Video, PDF, Word/Office, Text, Web Link).
 */
export function DocumentViewerModal({
  doc,
  onClose,
}: {
  doc: DocumentPreviewItem | null
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const kind = useMemo(() => (doc ? detectPreviewKind(doc) : 'WEB'), [doc])

  if (!doc || !doc.url) return null

  const isDarkSurface = kind === 'IMAGE' || kind === 'VIDEO'

  // Android WebView không render PDF trực tiếp → dùng Google Docs Viewer
  const webSource = (() => {
    if (kind === 'VIDEO') return { html: videoPlayerHtml(doc.url) }
    if (kind === 'OFFICE' || (kind === 'PDF' && Platform.OS === 'android')) {
      return { uri: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(doc.url)}` }
    }
    return { uri: doc.url }
  })()

  const handleOpenExternal = async () => {
    try {
      if (doc.url.startsWith('http')) {
        await WebBrowser.openBrowserAsync(doc.url)
      } else {
        await Linking.openURL(doc.url)
      }
    } catch {
      Linking.openURL(doc.url).catch(() => {})
    }
  }

  const subtitle = [
    kind === 'IMAGE'
      ? 'Hình ảnh'
      : kind === 'VIDEO'
        ? 'Video'
        : kind === 'PDF'
          ? 'Tài liệu PDF'
          : kind === 'OFFICE'
            ? 'Tài liệu Office'
            : kind === 'TEXT'
              ? 'Văn bản'
              : 'Liên kết',
    fmtSize(doc.fileSize),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Modal
      visible={!!doc}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <StatusBar hidden={false} barStyle={isDarkSurface ? 'light-content' : 'dark-content'} />
      <View style={[styles.root, { backgroundColor: isDarkSurface ? '#090D16' : '#F8FAFC' }]}>
        {/* Header Liquid Glass */}
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top + 8,
              backgroundColor: isDarkSurface ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.94)',
              borderBottomColor: isDarkSurface ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng"
            onPress={onClose}
            hitSlop={10}
            style={[
              styles.iconBtn,
              { backgroundColor: isDarkSurface ? 'rgba(255,255,255,0.12)' : '#F1F5F9' },
            ]}
          >
            <X size={19} color={isDarkSurface ? '#FFFFFF' : '#0F172A'} weight="bold" />
          </Pressable>

          <View style={styles.titleBox}>
            <Txt
              size={14}
              weight="700"
              numberOfLines={1}
              style={{ color: isDarkSurface ? '#FFFFFF' : '#0F172A' }}
            >
              {doc.title}
            </Txt>
            {subtitle ? (
              <Txt
                size={11}
                numberOfLines={1}
                style={{ color: isDarkSurface ? 'rgba(255,255,255,0.65)' : '#64748B', marginTop: 1 }}
              >
                {subtitle}
              </Txt>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở ngoài trình duyệt"
            onPress={() => void handleOpenExternal()}
            hitSlop={10}
            style={[
              styles.iconBtn,
              { backgroundColor: isDarkSurface ? 'rgba(255,255,255,0.12)' : '#FFF4EC' },
            ]}
          >
            <CornersOut size={18} color={isDarkSurface ? '#FFFFFF' : '#F27024'} />
          </Pressable>
        </View>

        {/* Nội dung xem file */}
        <View style={styles.body}>
          {kind === 'IMAGE' ? (
            <View style={styles.imageWrap}>
              <Image
                source={{ uri: doc.url }}
                style={styles.fullImage}
                contentFit="contain"
                cachePolicy="memory-disk"
                transition={180}
                onLoadStart={() => {
                  setLoading(true)
                  setLoadError(false)
                }}
                onLoadEnd={() => setLoading(false)}
                onError={() => {
                  setLoading(false)
                  setLoadError(true)
                }}
              />
            </View>
          ) : (
            <WebView
              key={doc.url}
              source={webSource}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              allowsFullscreenVideo
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              mixedContentMode="always"
              startInLoadingState={false}
              onLoadStart={() => {
                setLoading(true)
                setLoadError(false)
              }}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false)
                setLoadError(true)
              }}
              style={[styles.webview, { backgroundColor: isDarkSurface ? '#090D16' : '#FFFFFF' }]}
            />
          )}

          {loading && !loadError ? (
            <View style={styles.overlayCenter} pointerEvents="none">
              <View style={styles.loaderPill}>
                <ActivityIndicator size="small" color="#F27024" />
                <Txt size={12} weight="600" style={{ color: '#0F172A' }}>
                  Đang tải tài liệu…
                </Txt>
              </View>
            </View>
          ) : null}

          {loadError ? (
            <View style={styles.errorBox}>
              <View style={styles.errorIcon}>
                <FileText size={28} color="#F27024" />
              </View>
              <Txt size={15} weight="700" style={{ color: isDarkSurface ? '#FFFFFF' : '#0F172A', textAlign: 'center' }}>
                Không thể hiển thị xem trước trực tiếp
              </Txt>
              <Txt
                size={12.5}
                style={{
                  color: isDarkSurface ? 'rgba(255,255,255,0.7)' : '#64748B',
                  textAlign: 'center',
                  marginTop: 4,
                  marginBottom: 16,
                }}
              >
                Bạn vẫn có thể mở hoặc tải tệp bằng trình duyệt bên ngoài.
              </Txt>
              <Button title="Mở bằng trình duyệt / Tải xuống" variant="brand" onPress={() => void handleOpenExternal()} />
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    zIndex: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBox: { flex: 1, minWidth: 0 },
  body: { flex: 1, position: 'relative' },
  imageWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
  fullImage: { width: '100%', height: '100%' },
  webview: { flex: 1 },
  overlayCenter: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  errorBox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#FFF4EC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
})
