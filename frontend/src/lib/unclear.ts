import type { Source } from '../api/types'
import { isCited } from './citations'
import { cleanExcerpt } from './excerpt'

// "It agreed to vacate": the model often names whoever was mentioned last, and
// is sure about it. This finds answers that rest on such a sentence, so the
// reader can be told that the name is an interpretation. Plain text matching:
// it costs no AI request, but it can miss a case or warn when the name is right.

// A sentence that starts by pointing back to somebody. "It is submitted that"
// and the like point to nobody.
const POINTS_BACK =
  /^\W*(?:(?:thereafter|later|then|however|subsequently|also)\W+)?(he|she|they|the said \w+|it(?!\s+(?:is|was|has been|appears|seems)\b(?:\W+\w+){0,4}?\W+that\b))\b/i

const ADMITS_IT =
  /\bunclear\b|\bunnamed\b|not (?:\w+ ){0,3}(?:clear|named|identif\w+|specif\w+|stated?|determined)\b|\bdoes(?: not|n't) (?:\w+ )?(?:say|name|identify|specify|indicate|tell)\b/i

// How far around the matching words an answer may admit that it isn't clear.
const NEARBY = 400

export interface UnclearReference {
  sentence: string
  source: Source
}

const plain = (text: string) =>
  text
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/[\u2010-\u2013]/g, '-')
    .replace(/[*_]/g, '')

// "Rs. 500", "No. 47" and "A. K. Deshmukh" are not the end of a sentence.
const sentences = (text: string) => text.split(/(?<!\b(?:[A-Z]|Rs|No|Nos|Mr|Mrs|Ms|Dr|Smt|Shri|Adv|Hon|St|vs?))(?<=[.!?]["'”’]?)\s+|\n{2,}/)

// The words that carry the meaning, cut short so that "agreed" matches "agree".
const keywords = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 3 || /\d/.test(w)).map((w) => w.slice(0, 5))

const COMMON = new Set(['that', 'this', 'with', 'from', 'which', 'were', 'have', 'been', 'said', 'their', 'there', 'they', 'would', 'shall'].map((w) => w.slice(0, 5)))

// Names in a sentence: "Farida Sheikh" counts once. The first word doesn't
// count on its own, as every sentence starts with a capital.
const names = (sentence: string) => sentence.match(/(?:[A-Z][\p{L}.]+\s+)+[A-Z]\p{L}+/gu) ?? []

export function unclearReference(answer: string, sources: Source[]): UnclearReference | null {
  const text = plain(answer)
  const cited = sources.filter((s) => isCited(answer, s))

  for (const source of cited.length ? cited : sources) {
    const passage = sentences(plain(cleanExcerpt(source.excerpt ?? '')))
    for (let i = 0; i < passage.length; i++) {
      const match = POINTS_BACK.exec(passage[i])
      if (!match) continue

      const words = [...new Set(keywords(passage[i]))].filter((w) => !COMMON.has(w))
      if (words.length < 2) continue
      // Is this the sentence the answer rests on? Look at one line of the answer
      // at a time: a long answer has nearly every word somewhere.
      const at = position(text, words)
      if (at === null) continue

      const around = text.slice(Math.max(0, at - NEARBY), at + 2 * NEARBY)
      if (ADMITS_IT.test(around)) continue
      // Still written as "the said party": nobody was named.
      if (/^the said/i.test(match[1]) && around.toLowerCase().includes(match[1].toLowerCase())) continue
      // The sentence just before names exactly one person and the answer names the same one.
      const before = i > 0 ? names(passage[i - 1]) : []
      if (before.length === 1 && text.includes(before[0])) continue

      // The user already settled who is meant, and the answer follows that.
      if (source.corrections?.some((c) => follows(around, passage[i], c))) continue

      return { sentence: passage[i].trim(), source }
    }
  }
  return null
}

/** Does the answer have what the correction adds to this sentence, usually the name? */
function follows(answer: string, sentence: string, correction: { quote: string; text: string }): boolean {
  const inSentence = new Set(keywords(sentence))
  const quoted = keywords(correction.quote)
  if (!quoted.length || quoted.filter((w) => inSentence.has(w)).length < 0.6 * quoted.length) return false
  const inAnswer = new Set(keywords(answer))
  const added = keywords(correction.text).filter((w) => !inSentence.has(w) && !COMMON.has(w))
  return added.length > 0 && added.every((w) => inAnswer.has(w))
}

/** Where the answer uses most of these words within one sentence, or null. */
function position(answer: string, words: string[]): number | null {
  let start = 0
  for (const sentence of sentences(answer)) {
    const at = answer.indexOf(sentence, start)
    start = at + sentence.length
    const used = new Set(keywords(sentence))
    const shared = words.filter((w) => used.has(w)).length
    if (shared >= 2 && shared / words.length >= 0.6) return at
  }
  return null
}
