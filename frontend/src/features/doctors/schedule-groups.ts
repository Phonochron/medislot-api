import type { Schedule } from '../../api/types';
import { dayKey } from '../../lib/date';

export function groupSchedulesByDay(schedules: Schedule[]) {
  const groups = new Map<string, Schedule[]>();
  for (const schedule of [...schedules].sort(
    (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
  )) {
    const day = dayKey(schedule.startTime);
    const group = groups.get(day) ?? [];
    group.push(schedule);
    groups.set(day, group);
  }
  return [...groups].map(([day, slots]) => ({ day, slots }));
}

export function scheduleDayRange(day: string) {
  if (!day) return {};
  const from = new Date(`${day}T00:00:00+07:00`);
  return {
    from: from.toISOString(),
    to: new Date(from.getTime() + 86400000).toISOString(),
  };
}
