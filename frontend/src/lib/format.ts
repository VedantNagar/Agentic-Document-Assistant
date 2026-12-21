// Display helpers. Dates use the Indian English locale: "13 Dec 2026" reads
// the same everywhere, unlike 12/13/2026 (US) vs 13/12/2026.

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export const formatDate = (iso: string) => dateFormat.format(new Date(iso))
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso))

// Documents often give only a month or a year: "2021-03-19" -> "19 Mar 2021",
// "2021-03" -> "Mar 2021", "2021" -> "2021".
export function formatPartialDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  if (!month) return date
  // Built from numbers: new Date("2021-03-19") means midnight in London, which
  // is still the day before in America.
  const value = new Date(year, month - 1, day || 1)
  return day ? dateFormat.format(value) : value.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// "1 document", "3 documents"
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

// "Varun Pant" -> "VP", for the avatar circle.
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)).toUpperCase()
}
