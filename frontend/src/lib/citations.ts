import type { Source } from '../api/types'

// Models like to use look-alike characters: non-breaking spaces and hyphens.
const plain = (text: string) => text.replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u2010-\u2013]/g, '-').toLowerCase()

const MAX_UNCITED = 5

/**
 * About ten pages are searched per answer but only a few end up in it: the
 * cited ones are the "main" sources. If none is recognised as cited, the best
 * matches are (the list is sorted), and "cited" is false.
 */
export function splitSources(answer: string, sources: Source[]): { main: Source[]; others: Source[]; cited: boolean } {
  const main = sources.filter((s) => isCited(answer, s))
  if (main.length === 0) return { main: sources.slice(0, MAX_UNCITED), others: sources.slice(MAX_UNCITED), cited: false }
  return { main, others: sources.filter((s) => !main.includes(s)), cited: true }
}

/**
 * Does the answer cite this page, as in "(order.pdf, Page 4)" or
 * "order.pdf, Pages 4, 7-9"? We ask the model for this format, but nothing
 * forces it, so callers must cope with an answer in which nothing matches.
 */
export function isCited(answer: string, source: Source): boolean {
  if (!source.filename) return false
  const parts = plain(answer).split(plain(source.filename)).slice(1)
  return parts.some((after) => {
    const pages = /^[^\w]{0,4}(?:pages?|pp?\.?)\s*(\d(?:[\d\s,&-]|and|pages?|pp?\.)*)/.exec(after)
    if (!pages) return false
    return [...pages[1].matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)].some(
      ([, from, to]) => source.page_number >= Number(from) && source.page_number <= Number(to ?? from),
    )
  })
}
