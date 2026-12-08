import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { MentorshipSidebar } from './MentorshipSidebar'

export function MentorshipLayout({ children }: { children: ReactNode }) {
  const location = useLocation()
  const isChatPage = location.pathname.startsWith('/app/mentoring/chats/')

  // Chế độ tập trung cho Mentoring Workspace (/app/mentoring/chats/:id):
  // ẩn sidebar trái trên desktop để giải phóng ~260px cho 2 cột Workspace + Chat
  if (isChatPage) {
    return (
      <div className="mentoring-shell relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        {/* Ambient liquid mesh nhẹ phía sau các tấm kính mờ */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="absolute -left-24 top-12 h-80 w-80 rounded-full bg-brand-400/[0.07] blur-3xl dark:bg-brand-500/[0.08]" />
          <div className="absolute right-8 top-24 h-96 w-96 rounded-full bg-sky-400/[0.07] blur-3xl dark:bg-sky-500/[0.08]" />
          <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-mint-400/[0.05] blur-3xl dark:bg-mint-500/[0.05]" />
        </div>
        <div className="h-full min-h-0 min-w-0 flex-1 overflow-visible">
          {children}
        </div>
      </div>
    )
  }

  return (
    <div className="mentoring-shell grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6 xl:h-full xl:min-h-0 xl:grid-cols-[15rem_minmax(0,1fr)] xl:gap-6 2xl:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="min-w-0 xl:h-full xl:min-h-0">
        <MentorshipSidebar />
      </div>
      <div className="min-w-0 xl:h-full xl:min-h-0 xl:overflow-y-auto xl:pb-12 xl:pr-2 chat-scrollbar">
        {children}
      </div>
    </div>
  )
}
