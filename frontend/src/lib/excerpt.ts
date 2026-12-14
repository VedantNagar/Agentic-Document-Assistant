// Turn a raw chunk of document text into a readable passage for the
// "Sources" box. Done here rather than in the backend so it also tidies
// excerpts already saved in old answers.
//
// Raw text from scanned PDFs (OCR) has three problems:
//   1. A line break at the end of every printed line, so a passage shows as
//      a narrow column of half-sentences.
//   2. Junk "lines" made from stamps, signatures and specks: "-al", "\b", "bEL".
//   3. Chunks indexed before the chunker fix start in the middle of a word:
//      "mplementation of the order…".

// A short single token with odd capitals is OCR noise from a stamp or a
// signature ("QUAt", "bEL"), not a word.
const ODD_CAPS = /[a-z][A-Z]|[A-Z]{2,}[a-z]/

function isJunkLine(line: string): boolean {
  const alnum = line.replace(/[^\p{L}\p{N}]/gu, '').length
  if (alnum < 3) return true
  return !line.includes(' ') && line.length <= 5 && ODD_CAPS.test(line)
}

export function cleanExcerpt(raw: string): string {
  let cutStart = false
  let source = raw.replace(/\r/g, '').trimStart()

  // An all-caps stub alone on the first line ("TION") is the tail of a
  // heading word cut in half.
  const firstLine = /^([A-Z]{1,4})\n/.exec(source)
  if (firstLine) {
    source = source.slice(firstLine[0].length)
    cutStart = true
  }

  const paragraphs = source
    .split(/\n\s*\n/) // blank lines are real paragraph breaks; keep them
    .map((para) =>
      para
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !isJunkLine(l))
        .join('\n')
        // A word split across lines with a hyphen ("imple-\nmentation").
        .replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2')
        // Any other line break inside a paragraph is just the printed line width.
        .replace(/\n/g, ' ')
        .replace(/\s{2,}/g, ' '),
    )
    .filter(Boolean)

  let text = paragraphs.join('\n\n')

  // A chunk starting with a lowercase letter almost always starts mid-word
  // or mid-sentence; drop the fragment up to the first space.
  if (/^\p{Ll}/u.test(text)) {
    const space = text.indexOf(' ')
    if (space > 0) {
      text = text.slice(space + 1)
      cutStart = true
    }
  }
  if (!text) return ''

  // Show that the passage is cut out of a longer text.
  if (cutStart) text = '…' + text
  if (!/[.!?:;)"'”’]$/.test(text)) text += '…'
  return text
}
