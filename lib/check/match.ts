import type { Entry } from '../read/types.ts'
import { contains, squash, words, yearsIn } from '../text.ts'
import type { Work } from './catalogue.ts'

export type Match = { work: Work; same: boolean; differs: ('authors' | 'year')[] }

/** Laws, court cases and unpublished papers aren't in any catalogue this tool can search. */
export const isLaw = (text: string) =>
  // The year follows the name at once: "Act 1999", "Regulation (EU) 2016/679". In "Business Responses to Regulation (Edward Elgar, 2011)" it doesn't.
  /\b(Act|Regulations?|Rules|Bill|Determination|Directive|Ordinance|Code)(\s*\([^()]{1,60}\))*,?\s*(of\s+)?((1[89]|20)\d{2}\b|\(No\.?\s*\d+ of (1[89]|20)\d{2}\))/.test(text)
  || /\s(v|vs)\.?\s+[\p{Lu}]/u.test(text) || /\[(19|20)\d{2}\]\s+[A-Z]{2,}/.test(text) || /\b\d+\s+(U\.?S\.?C\.?|C\.?F\.?R\.?|F\.\s?[23]d|S\.\s?Ct\.)(?=[\s\d§])/.test(text)
export const isPrivate = (text: string) => /on file with|unpublished|internal (document|memo|paper)|personal communication|interview with|in confidence/i.test(text)
/** A note that only points to another one: "Ibid 12.", "See above n 41.", "Crawford (n 48) 47." */
export const isBackReference = (text: string) =>
  (words(text).length < 12 && (BACK.test(text) || SHORT.test(text))) || /^\W*ibid\W+(above|supra|see above)\s+n\b/i.test(text)
// "ID cards are checked" and "Above all, …" don't point anywhere.
const BACK = /^\W*(?:ibid\b|id(?:[.,]|\s+at\b|\s*$)|(?:see\s+)?(?:above|supra)\W+(?:n|note)\b|see\s+note\s+\d|op\.?\s?cit\b)/i
const SHORT = /^\W*n \d|^\W*(?:see (?:also )?|See (?:also )?)?\p{Lu}[^;:()\d]{1,60}(?:\((?:above )?n\.? ?\d{1,3}\)|,? (?:above|supra) (?:n|note)\.? ?\d{1,3}\b)/u

/** The source a note stands for: itself, or the one that "Ibid." or "above n 41" means. Nothing when that one isn't there. */
export function meant(entries: Entry[], at: number): Entry | undefined {
  const entry = entries[at], number = (one: Entry) => Number(one.label?.match(/\d+$/)?.[0] ?? NaN), kind = (one: Entry) => one.label?.replace(/\d+$/, '')
  if (!isBackReference(entry.text)) return entry
  const wanted = entry.text.match(/\b(?:n|note)\.? ?\(?(\d{1,3})\b/i)?.[1]
  if (wanted) {
    for (let back = at - 1; back >= 0; back--) if (number(entries[back]) === Number(wanted) && kind(entries[back]) === kind(entry)) return meant(entries, back)
    return undefined
  }
  // "Ibid." means the note just before it. When that number is missing, nobody can say what it means.
  return at > 0 && !(number(entry) - number(entries[at - 1]) > 1) ? meant(entries, at - 1) : undefined
}

/** The law itself, without the section, so that ten footnotes to one Act are one source. */
export const lawIn = (text: string) => text.match(/^.*?\b(?:1[89]|20)\d{2}\b(?:\s*\((?:No \d+|Cth|NSW|Vic|Qld|SA|WA|Tas|ACT|NT|UK|EU)\))*/)?.[0].replace(/^see (as examples?|also)?,?\s*/i, '') ?? text

const VOLUME = /\b\d+\s*\(\s*[\w–\- ]{1,12}\)\s*[:,;.]?\s*(pp?\.?\s*)?[a-z]?\d+|\b(19|20)\d{2}\s*;\s*\d+|\bvol(ume)?\.?\s*\d|\bpp?\.\s*\d+|\((19|20)\d{2}\)\s*\d{1,3}\s*(\(\d|\p{Lu})|,\s\d{1,4},\s*[a-z]{0,2}\d{1,7}\b/iu
const JOURNAL = /\b(journal|proceedings|quarterly|annals|transactions|lancet|jama|bmj|plos|nature|pediatrics|psychiatry|law review|et al|doi)\b/i
const PUBLISHER = /\b(university press|edward elgar|routledge|springer|wiley|elsevier|palgrave|blackwell|sage publications|mcgraw|pearson|penguin|random house|harper\s?collins|simon & schuster|norton)\b|\bpress(?=\s*[,;.)]|\s+(?:19|20)\d{2})/i

/** Is this the kind of source a catalogue should know: a journal article, a book, a conference paper? */
export const isBook = (text: string) => PUBLISHER.test(text) || /press|publish|books|\(\s*[^()]*,\s*(19|20)\d{2}\)/i.test(text)
export const isPublished = (text: string) => VOLUME.test(text) || JOURNAL.test(text) || PUBLISHER.test(text)

/** Without "See, eg," and the like, which stand before a source and aren't part of it. */
export const plain = (entry: string) => entry.replace(/^\W*(?:but |cf\.? |compare )?(?:see|cf)\b(?:,?\s*(?:also|eg|e\.g\.?|for example|generally|further|in particular|especially)\b\.?)*[,:]?\s+(?=[\p{Lu}‘“'"\d]|van\b|von\b|de\b)/iu, '')

/** The book a chapter stands in: "‘Title’ in Jane Doe (ed), The Book (Publisher, 2021)". */
export function bookIn(entry: string): string | null {
  const found = plain(entry).match(/[’'”"]\s*,?\s*in:?\s+[^()]{3,160}\((?:eds?|editors?)\.?\),?\s+([^()]{8,200}?)\s*\(/iu)
  return found && words(found[1]).length >= 2 ? tidy(found[1]) : null
}

/** The title inside an entry, whatever style the entry is written in. null when it can't be told apart. */
export function titleIn(written: string): string | null {
  const entry = plain(written)
  // A web address may be cut up by line breaks, so everything after it goes too, unless it comes first.
  const before = entry.search(/https?:\/\//)
  const text = (before > 24 ? entry.slice(0, before) : entry.replace(/https?:\/\/\S+/g, ' ')).replace(/\b(?:doi:?\s*)?10\.\d{4,9}\/\S+/gi, ' ').replace(/\s+/g, ' ').trim()
  // Between single quotes an apostrophe can stand: ‘Corporate Taxpayers’ Experience’ (2022). The last quote is followed by a bracket, a comma or "in".
  // A note may also quote the source itself, in brackets: (“Experts who addressed the committee…”).
  const quoted = [...text.matchAll(/[“"]([^”"]{12,300})[”"]/g)].find(one => !isInBrackets(text.slice(0, one.index))) ?? text.match(/(?:^|[\s,(])[‘'’](?=[\p{Lu}\d‘“])(.{8,300}?[^\s])\s?(?:(?<=[.?!,])[’'](?=\s)|[’'](?=\s*(?:[(),.;:<\[]|in\b|\d|$)))/u)
  if (quoted) return tidy(quoted[1])
  // APA: the title follows the year in brackets.
  const after = text.match(/\((?:(?:19|20)\d{2}[a-z]?(?:,[^)]{0,24})?|n\.\s?d\.)\)\.?,?\s+(.{8,})/)
  if (after && text.indexOf(after[0]) < 260 && !/^\d+\s*(\(|,|:|\p{Lu}|$)/u.test(after[1])) {
    const first = sentences(after[1])[0]
    if (words(first).length >= (before > 0 ? 2 : 3)) return tidy(first)
  }
  // Law style: Author, Title (Publisher, 2002). The author may be an office: "Department of Finance (Cth)".
  const book = text.match(/^[^,(“"‘]{3,110}(?:\([^)]{2,12}\))?,\s*(?=\p{Lu})((?:[^()]|\([^)]{1,30}\)(?=[^()]*\([^)]*\d{4})){12,240}?)\s*\([^()]*(?:19|20)\d{2}[^()]*\)/u)
  if (book && !/\.\s+\p{Lu}[^.]{20,}/u.test(book[0])) return tidy(/^\p{Lu}[\p{L}’'-]+(?:\s\p{Lu}[\p{L}’'-]+)?,/u.test(text) ? book[1].replace(FIRST_NAME, '') : book[1])
  // Vancouver and AMA: authors. title. journal.
  const parts = sentences(text.replace(AUTHORS, '').replace(AUTHORS_DOTTED, '').replace(AUTHOR_FIRST, '')).filter(part => words(part).length >= 3 && !isNames(part) && !PUBLISHER.test(part) && !VOLUME.test(part) && !/^\(\s*[“"‘]/.test(part))
  const best = parts.slice(0, 3).sort((one, two) => words(two).length - words(one).length)[0]
  if (best) return tidy(tidy(parts[0].length > best.length * 0.55 ? parts[0] : best).replace(TAIL, ''))
  return null
}

// "Lessons learned, Session 2022-23, HC 1659, July 2023, accessed February 2024": British government papers write all this without a bracket.
const TAIL = /(?:,\s+(?:session\s+(?:19|20)\d{2}\s?[–-]\s?\d{2,4}\b.*|(?:accessed|viewed|retrieved)\b.*|(?:\d{1,2}\s+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+(?:19|20)\d{2}))+$/i

const isInBrackets = (before: string) => before.split('(').length > before.split(')').length

// "Ayres I, Braithwaite J. Responsive regulation." A single initial before the full stop would look like a name that goes on.
const AUTHORS = /^(?:\p{Lu}[\p{L}’'-]+(?:\s\p{Lu}?[\p{L}’'-]+)?\s\p{Lu}{1,3}(?:,\s+(?:and\s+|&\s+)?|(?=\.)))+(?:et al)?\.\s+(?=[\p{Lu}\d“"‘])/u
// "Duthie, S. J. Folate and cancer: how DNA damage…"
const AUTHORS_DOTTED = /^(?:\p{Lu}[\p{L}’'-]+(?:\s\p{Lu}[\p{L}’'-]+)?,\s+(?:\p{Lu}\.[\s-]*){1,3}(?:,\s*(?:(?:&|and)\s+)?|(?:&|and)\s+)?)+(?:et al\.?,?\s+)?(?=[\p{Lu}\d“"‘])/u
// "Tyler, Tom R. Why People Obey the Law." MLA and Chicago.
const AUTHOR_FIRST = /^\p{Lu}[\p{L}’'-]+(?:\s\p{Lu}[\p{L}’'-]+)?,\s+\p{Lu}[\p{L}’'-]*(?:\s\p{Lu}(?:[\p{L}’'-]+|(?=\.)))?(?:,?\s+(?:and|&)\s+(?:\p{Lu}[\p{L}’'-]*\.?\s+){1,3}\p{Lu}[\p{L}’'-]+|,\s+et al)?\.\s+(?=[\p{Lu}\d])/u
// "Braithwaite, John, Restorative Justice": what stands between the first two commas is a first name.
const FIRST_NAME = /^(?:\p{Lu}[\p{L}.’'-]*\s*){1,3}(?:\s*(?:and|&)\s+(?:\p{Lu}[\p{L}.’'-]*\s*){1,4})?,\s*(?=\p{Lu}\S*(?:\s+\S+){2})/u
// "Martin Cave and Martin Lodge, Understanding Regulation" still starts with authors.
const NAMES = /^(?:\p{Lu}[\p{L}.’'-]*,?\s+){1,8}(?:and|&)\s+(?:\p{Lu}[\p{L}.’'-]*\s*){1,4},\s*(?=\p{Lu}\S*(?:\s+\S+){2})/u
const tidy = (title: string) => title.replace(NAMES, '').replace(/^[\s,.:;–-]+|[\s,.:;–-]+$/g, '').replace(/\s*\[[^\]]*\]$/, '')

/** Splits at full stops that end something, not at those after an initial or a short form. */
const sentences = (text: string) =>
  text.replace(/(\b(?:\p{Lu}|vs?|al|eds?|no|vol|pp?|St|Dr|Jr|Sr|Inc|Ltd|Co|U\.S|e\.g|i\.e))\./giu, '$1\u0001').replace(/([?!])\.\s+/g, '$1\u0002').split(/(?<=[.?!])\s+(?=[\p{Lu}\d“"‘(])|\u0002/u).map(part => part.replaceAll('\u0001', '.').trim()).filter(Boolean)

/** A run of surnames and initials, not a title. */
function isNames(part: string) {
  // "Children’s IQ Scores: A Review of US Adults" has capitals too, but a list of names has no "of" or "in".
  if (/\s(in|of|on|to|the|for|with|from|at|by|is|are|after|as|an?)\s/.test(part)) return false
  const all = part.replace(/[.,;&]/g, ' ').split(/\s+/).filter(word => word && !/^(and|et|al|jr|sr|eds?)$/i.test(word))
  const initials = all.filter(word => /^\p{Lu}{1,3}$/u.test(word)).length
  return all.length > 1 && (initials / all.length >= 0.34 || (/\bet al\b/i.test(part) && all.length < 9))
}

/** Compares an entry with one record from a catalogue. */
export function compare(entry: string, title: string | null, work: Work): Match | null {
  const names = [work.title, ...work.also].filter(name => squash(name).length >= 12)
  const text = squash(entry)
  // "Centers for Disease Control and Prevention (CDC)" is often written without the short form.
  const known = work.authors.slice(0, 6).flatMap(name => [name, name.replace(/\s*\([^)]*\)/g, '')]).map(squash).filter(name => name.length > 1)
  const named = known.some(name => text.includes(name))
  // "Administrative Discretion" also stands inside "The Rule of Law and Administrative Discretion", and is another work.
  const covers = (name: string, most: number) => !title || contains(name, title) >= most
  const exact = names.some(name => squash(name).length >= 20 && text.includes(squash(name)) && (covers(name, 0.75) || (named && squash(name).length >= 45)))
  // "Restorative Justice: The Question of Evidence" isn't "Restorative Justice" from another year. With only the main title in common, all else has to fit.
  const whole = covers(work.title, 0.75) && contains(entry, work.title) >= 0.75
  // Library records often leave the subtitle out: "The Anxious Generation". Then the author has to fit.
  const main = title?.split(/[:?!]\s|\s?[–—]\s/)[0] ?? ''
  const short = words(main).length >= 2 && main.length < title!.length && [work.title, ...work.also].some(name => squash(name) === squash(main))
  const near = names.some(name => contains(entry, name) >= 0.88 && (title ? covers(name, 0.85) : squash(name).length >= 40))
  if (!exact && !near && !(short && (named || words(main).length >= 6))) return null
  if (!work.authors.length && words(work.title).length < 6) return null
  // An entry without authors, or with an office as its author, can't name the wrong people.
  const ahead = title ? entry.slice(0, Math.max(0, entry.toLowerCase().indexOf(title.toLowerCase().slice(0, 24)))) : entry
  const people = /\p{Lu}[\p{L}’'-]+,?\s+(?:\p{Lu}\.|\p{Lu}{1,3}\b)|\bet al\b|\p{Lu}\p{Ll}+\s+(?:\p{Lu}\.?\s+)?\p{Lu}[\p{L}’'-]+,\s*$/u.test(ahead) && !/\b(department|centers?|centre|agency|commission|office|ministry|institute|council|committee|organi[sz]ation|bureau|program(me)?|society|association|academy|foundation|university|government)\b/i.test(ahead)
  const authors = named || !work.authors.length || (!people && words(work.title).length >= 6 && (whole || short))
  const years = yearsIn(entry)
  // Old volumes were put online decades later, and some catalogues give that year instead.
  const online = /crossref|doi/i.test(work.from) && named && whole
  const year = !work.year || !years.length || years.some(one => Math.abs(one - work.year!) <= 1 || (online && work.year! > one && one < 2002))
  if (!whole && !(authors && year)) return null
  if (authors && (year || exact || short)) return { work, same: year, differs: year ? [] : ['year'] }
  // A short title that happens to appear inside a longer one isn't the same work.
  if (!near) return null
  return { work, same: false, differs: [...(authors ? [] : ['authors' as const]), ...(year ? [] : ['year' as const])] }
}

/** The best match among several records: the same work first, then one that differs in something. */
export function best(entry: string, title: string | null, works: Work[]): Match | null {
  const found = works.map(work => compare(entry, title, work)).filter(match => match !== null)
  return found.find(match => match.same) ?? found.sort((one, two) => one.differs.length - two.differs.length)[0] ?? null
}

/** The record that shares most of its telling words, so a person can see what was found instead. */
export function nearest(title: string | null, works: Work[]): Work | null {
  const wanted = [...new Set(words(title ?? '').filter(word => word.length > 3))]
  if (wanted.length < 4) return null
  const scored = works.map(work => { const has = new Set(words(work.title)); return { work, score: wanted.filter(word => has.has(word)).length / wanted.length } }).sort((one, two) => two.score - one.score)
  return scored[0]?.score >= 0.6 ? scored[0].work : null
}
