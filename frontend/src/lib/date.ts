const zone = 'Asia/Jakarta';
export const dateLabel = (value: string) =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: zone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
export const timeLabel = (value: string) =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(value))
    .replace('.', ':');
export const dayKey = (value: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
export const todayWib = () => dayKey(new Date().toISOString());
export const canChangeAppointment = (
  status: string,
  start: string,
  now = Date.now(),
) => status === 'CONFIRMED' && new Date(start).getTime() > now;
export const passwordValid = (value: string) =>
  value.length >= 12 && new TextEncoder().encode(value).length <= 72;
export const initials = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
