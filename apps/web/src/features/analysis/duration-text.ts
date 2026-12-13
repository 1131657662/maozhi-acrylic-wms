import { dashboardCopy as copy } from './dashboard-copy';
import { analysisCopy as labels, chartLimits } from './analysis-copy';

export function durationText(hours: number | null) {
  if (hours === null) return copy.unknown;
  const minutes = hours * chartLimits.minutesPerHour;
  if (minutes > 0 && minutes < 1) return labels.minuteLess;
  if (minutes >= 1 && hours < 1) return `${Math.floor(minutes)} ${labels.minutes}`;
  const whole = Math.floor(minutes / chartLimits.minutesPerHour);
  const remainder = Math.floor(minutes) % chartLimits.minutesPerHour;
  return [`${whole.toLocaleString('zh-CN')} ${copy.hours}`, remainder ? `${remainder} ${labels.minutes}` : '']
    .filter(Boolean)
    .join(' ');
}
