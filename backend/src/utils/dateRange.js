import dayjs from 'dayjs';

export function resolveDateRange(dateRange = 'THIS_MONTH', customStart, customEnd) {
  const now = dayjs();
  switch (dateRange) {
    case 'TODAY':
      return { start: now.startOf('day').toDate(), end: now.endOf('day').toDate(), label: 'Today' };
    case 'YESTERDAY': {
      const y = now.subtract(1, 'day');
      return { start: y.startOf('day').toDate(), end: y.endOf('day').toDate(), label: 'Yesterday' };
    }
    case 'LAST_7_DAYS':
      return { start: now.subtract(6, 'day').startOf('day').toDate(), end: now.endOf('day').toDate(), label: 'Last 7 Days' };
    case 'LAST_30_DAYS':
      return { start: now.subtract(29, 'day').startOf('day').toDate(), end: now.endOf('day').toDate(), label: 'Last 30 Days' };
    case 'PREVIOUS_MONTH': {
      const pm = now.subtract(1, 'month');
      return { start: pm.startOf('month').toDate(), end: pm.endOf('month').toDate(), label: 'Previous Month' };
    }
    case 'THIS_YEAR':
      return { start: now.startOf('year').toDate(), end: now.endOf('year').toDate(), label: 'This Year' };
    case 'PREVIOUS_YEAR': {
      const py = now.subtract(1, 'year');
      return { start: py.startOf('year').toDate(), end: py.endOf('year').toDate(), label: 'Previous Year' };
    }
    case 'CUSTOM': {
      const start = customStart ? dayjs(customStart).startOf('day').toDate() : now.startOf('month').toDate();
      const end = customEnd ? dayjs(customEnd).endOf('day').toDate() : now.endOf('day').toDate();
      return { start, end, label: 'Custom Range' };
    }
    case 'THIS_MONTH':
    default:
      return { start: now.startOf('month').toDate(), end: now.endOf('month').toDate(), label: 'This Month' };
  }
}
