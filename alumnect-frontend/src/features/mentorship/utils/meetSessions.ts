import type { MentoringMeetSession } from '../model/mentoringTaskTypes'

/** Buổi họp còn hiệu lực để tham gia */
export const isMeetJoinable = (s: MentoringMeetSession) => s.status === 'SCHEDULED' || s.status === 'IN_PROGRESS'

/** Sắp tới (SCHEDULED/IN_PROGRESS) trước theo giờ tăng dần, rồi các buổi đã qua theo giờ giảm dần */
export function sortMeetSessions(list: MentoringMeetSession[]): MentoringMeetSession[] {
  const time = (s: MentoringMeetSession) => new Date(s.scheduledStartTime).getTime() || 0
  const upcoming = list.filter(isMeetJoinable).sort((a, b) => time(a) - time(b))
  const past = list.filter((s) => !isMeetJoinable(s)).sort((a, b) => time(b) - time(a))
  return [...upcoming, ...past]
}
