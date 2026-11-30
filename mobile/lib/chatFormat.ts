const DAY = 24 * 3600 * 1000;

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// "Today", "Yesterday" or a date, for the separators in a chat
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: diff > 300 ? 'numeric' : undefined });
}

export function sameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

// Short time for the chat list: the clock today, otherwise the day
export function listTime(iso: string): string {
  return sameDay(iso, new Date().toISOString()) ? clock(iso) : dayLabel(iso);
}