import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Work } from '../lib/check/catalogue.ts'
import { best, bookIn, compare, isBackReference, isLaw, isPublished, lawIn, titleIn } from '../lib/check/match.ts'

test('the title is found in every common way of writing a source', () => {
  const same: [string, string][] = [
    ['Tyler, T. R. (2006). Why people obey the law. Princeton University Press.', 'Why people obey the law'],
    ['Hales CM, Carroll MD, Fryar CD, Ogden CL. Prevalence of Obesity Among Adults and Youth: United States, 2015-2016. NCHS Data Brief. 2017;(288):1-8.', 'Prevalence of Obesity Among Adults and Youth: United States, 2015-2016'],
    ['Tyler TR. Why People Obey the Law. Princeton University Press; 2006. doi:10.1000/other', 'Why People Obey the Law'],
    ['Bradner S. Key words for use in RFCs to Indicate Requirement Levels. RFC 2119. 1997. https://www.rfc-editor.org/rfc/rfc2119', 'Key words for use in RFCs to Indicate Requirement Levels'],
    ['Ayres I, Braithwaite J. Responsive regulation: transcending the deregulation debate. Oxford University Press; 1992.', 'Responsive regulation: transcending the deregulation debate'],
    ['Keyes KM, Gary D, O’Malley PM, et al. Recent increases in depressive symptoms among US adolescents. Soc Psychiatry Psychiatr Epidemiol. 2019;54(8):987-996.', 'Recent increases in depressive symptoms among US adolescents'],
    ['Tyler, Tom R. Why People Obey the Law. Princeton: Princeton University Press, 2006.', 'Why People Obey the Law'],
    ['John S. Smith. The Long History of Offices. Oxford University Press; 2001.', 'The Long History of Offices'],
    ['Braithwaite, John, Restorative Justice and Responsive Regulation (Oxford University Press, 2002).', 'Restorative Justice and Responsive Regulation'],
    ["Will Bateman, 'Algorithmic Decision-Making and Legality: Public Law Dimensions' (2020) 94(7) Australian Law Journal 520, 520-530", 'Algorithmic Decision-Making and Legality: Public Law Dimensions'],
    ["Rodney J Brown, ‘A Matter of Trust? Corporate Taxpayers’ Experience with the ATO’s Justified Trust Program' (2022) 51(3) Australian Tax Review 258", 'A Matter of Trust? Corporate Taxpayers’ Experience with the ATO’s Justified Trust Program'],
    ["Department of Employment (Cth), 'Secretary's Opening Statement', Assuring the integrity of the Framework (Web Page, 26 February 2025)", "Secretary's Opening Statement"],
    ['See, eg, Scarlet Wilcock, Policing Welfare Fraud: The Government of Welfare Fraud and Non-Compliance (Routledge, 2023) 85-89', 'Policing Welfare Fraud: The Government of Welfare Fraud and Non-Compliance'],
    ["Boughey, Janina and Lisa Burton Crawford, 'Executive Power in an Age of Statutes’ in Janina Boughey and Lisa Burton Crawford (eds), Interpreting Executive Power (Federation Press, 2020)", 'Executive Power in an Age of Statutes'],
    ['Taylor KW, Eftim SE, Sibrizzi CA, et al. Fluoride Exposure and Children’s IQ Scores: A Systematic Review and Meta-Analysis. JAMA Pediatr. 2025;179(3):282.', 'Fluoride Exposure and Children’s IQ Scores: A Systematic Review and Meta-Analysis'],
    ['Waters KA, Chawla J, Harris MA, et al. Cognition after early tonsillectomy for mild OSA. Pediatrics. 2020;145(2): e20191450', 'Cognition after early tonsillectomy for mild OSA'],
    ['Lenzer, J. (2015). Centers for Disease Control and Prevention: protecting the private good?. bmj, 350', 'Centers for Disease Control and Prevention: protecting the private good?'],
    ['Duthie, S. J. Folate and cancer: how DNA damage, repair and methylation impact on colon carcinogenesis. (2021) J. Inherit. Metab. Dis. 34, 101–109', 'Folate and cancer: how DNA damage, repair and methylation impact on colon carcinogenesis'],
    ['CDC Foundation. (n.d.). Take Action. Retrieved May 15, 2025, from https://www.cdcfoundation.org/take-action.', 'Take Action'],
    ['Jensen, P. S., Arnold, L. E., & Hur, K. (2007). 3-year follow-up of the NIMH MTA study. Journal of the American Academy of Child & Adolescent Psychiatry, 46(8), 989–1002.', '3-year follow-up of the NIMH MTA study'],
    ['Institute of Medicine. 2013. The childhood immunization schedule and safety: Stakeholder concerns and future studies. Washington, DC: The National Academies Press. (“Experts who addressed the committee pointed not to a body of evidence” and “studies designed to examine the long-term effects have not been conducted.”)', 'The childhood immunization schedule and safety: Stakeholder concerns and future studies'],
    ['World Health Organization. Obesity and overweight fact sheet for policy makers. Geneva; 2021.', 'Obesity and overweight fact sheet for policy makers'],
    ['Comptroller and Auditor General, Lessons learned: Cross-government working, Session 2022-23, HC 1659, National Audit Office, July 2023, accessed February 2024.', 'Lessons learned: Cross-government working'],
    ['Danielle Keats Citron, ‘Technological Due Process’ (2008) 85(6) Washington University Law Review 1249, 1275–6.', 'Technological Due Process'],
    ['John Braithwaite, Restorative Justice and Responsive Regulation (Oxford University Press, 2002) 29–31.', 'Restorative Justice and Responsive Regulation'],
    ['Robert Baldwin, Martin Cave and Martin Lodge, Understanding Regulation: Theory, Strategy, and Practice (Oxford University Press, 2nd ed, 2012) 259–262.', 'Understanding Regulation: Theory, Strategy, and Practice'],
    ['Department of Finance (Cth), Commonwealth Risk Management Policy (Policy Document, July 2014) https://www.finance.gov.au/x.', 'Commonwealth Risk Management Policy'],
    ['Vasarhelyi, Michael, and Miklos Alles. “The ‘Now’ Economy and the Traditional Accounting Reporting Model.” International Journal of Accounting Information Systems 9, no. 4 (2008): 227–39.', 'The ‘Now’ Economy and the Traditional Accounting Reporting Model'],
  ]
  for (const [entry, title] of same) assert.equal(titleIn(entry), title)
})

const work = (title: string, authors: string[], year: number): Work => ({ title, also: [], authors, year, url: 'https://doi.org/10.1/x', from: 'Crossref' })

test('a record counts as the same work only when title, authors and year agree', () => {
  const entry = 'Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', title = 'Why People Obey the Law'
  assert.equal(compare(entry, title, work('Why People Obey the Law', ['Tyler'], 2006))?.same, true)
  assert.equal(compare(entry, title, work('Why People Obey the Law', ['Tyler'], 2007))?.same, true, 'online and in print a year apart')
  assert.deepEqual(compare(entry, title, work('Why People Obey the Law', ['Tyler'], 1990))?.differs, ['year'])
  assert.deepEqual(compare(entry.replace('2006', '2006a'), title, work('Why People Obey the Law', ['Tyler'], 1990))?.differs, ['year'])
  assert.deepEqual(compare(entry, title, work('Why People Obey the Law', ['Meares', 'Fagan'], 2006))?.differs, ['authors'])
  assert.equal(compare(entry, title, work('Obey', ['Tyler'], 2006)), null)
  assert.equal(compare(entry, title, work('The Law of the People', ['Tyler'], 2006)), null)
})

test('a shorter title inside a longer one is another work', () => {
  const entry = 'Lisa Burton Crawford, The Rule of Law and Administrative Discretion (Federation Press, 2021) 112–115.', title = 'The Rule of Law and Administrative Discretion'
  assert.equal(titleIn(entry), title)
  assert.equal(compare(entry, title, work('Administrative Discretion', [], 2021)), null)
  assert.equal(compare(entry, title, work('Administrative Discretion', ['Crawford'], 2021)), null)
})

test('a work with a longer title and another year is another work', () => {
  const entry = 'John Braithwaite, Restorative Justice and Responsive Regulation (Oxford University Press, 2002) 29–32.', title = 'Restorative Justice and Responsive Regulation'
  assert.equal(compare(entry, title, { ...work('Restorative Justice and Responsive Regulation: The Question of Evidence', ['Braithwaite'], 2014), also: [title] }), null)
  assert.equal(compare(entry, title, work('Restorative Justice & Responsive Regulation', ['Braithwaite'], 2002))?.same, true)
})

test('the book around a chapter is found', () => {
  assert.equal(bookIn('Lyria Bennett Moses, ‘Laws for Machines and Machine-made Laws’ in Janina Boughey and Katie Miller (eds), The Automated State: Implications, Challenges and Opportunities for Public Law (Federation Press, 2021) 230.'), 'The Automated State: Implications, Challenges and Opportunities for Public Law')
  assert.equal(bookIn('Tyler TR. Why People Obey the Law. Princeton University Press; 2006.'), null)
})

test('footnotes to one Act are one law', () => {
  const act = 'Social Security (Administration) Act 1999 (Cth)'
  for (const text of [act + ' pt 3 div 3AA', act + ' s 42AF(2)(d).', 'See as examples, ' + act]) assert.equal(lawIn(text), act)
})

test('offices and entries without an author don’t name the wrong people', () => {
  const title = 'Participation in high school physical education--United States, 1991-2003', record = work(title, ['Centers for Disease Control and Prevention (CDC)'], 2004)
  assert.equal(compare('Centers for Disease Control and Prevention. (2004). Participation in high school physical education-United States, 1991-2003. MMWR, 53(36), 844-847.', 'Participation in high school physical education-United States, 1991-2003', record)?.same, true)
  const long = 'Limiting social media use decreases depression, anxiety, and fear of missing out in youth', other = work(long, ['Davis', 'Goldfield'], 2024)
  assert.equal(compare(`${long}. Psychology of Popular Media, 14(1), 1-11. 2024.`, long, other)?.same, true)
  assert.equal(compare(`Miller, J. R., & Okafor, B. (2024). ${long}. Psychology of Popular Media, 14(1), 1-11.`, long, other)?.same, false)
})

test('a library record without the subtitle is the same book when the author fits', () => {
  const title = 'The Anxious Generation: How the Great Rewiring of Childhood Is Causing an Epidemic of Mental Illness', entry = `Haidt, J. (2024). ${title}. Penguin Press.`
  assert.equal(compare(entry, title, work('The Anxious Generation', ['Haidt'], 2024))?.same, true)
  assert.equal(compare(entry, title, work('The Anxious Generation', ['Kottler'], 2014)), null)
  assert.equal(compare('Shrier, A. (2024). Bad Therapy: Why the Kids Aren’t Growing Up. Penguin.', 'Bad Therapy: Why the Kids Aren’t Growing Up', { ...work('Bad Therapy', ['Shrier'], 2024), year: undefined })?.same, true)
  const invented = 'The Rule of Law and Administrative Justice in the Welfare State: A Study of Centrelink'
  assert.equal(compare(`Lisa Burton Crawford, ${invented} (Federation Press, 2021) 47–9.`, invented, work('The Rule of Law and the Australian Constitution', ['Crawford'], 2017)), null)
})

test('an old volume that went online later is the same work', () => {
  const title = 'Human breast milk contamination in the United States and Canada by chlorinated insecticides', record = work(title, ['Calabrese'], 2008)
  assert.equal(compare(`Calabrese, E. J. (1982). ${title}. J Am Coll Toxicol, 1(3), 91-98.`, title, record)?.same, true)
  assert.deepEqual(compare(`Calabrese, E. J. (2019). ${title}. J Am Coll Toxicol, 1(3), 91-98.`, title, record)?.differs, ['year'])
})

test('the best record wins over a similar one', () => {
  const entry = 'Tyler TR. Why People Obey the Law. Princeton University Press; 2006.'
  const found = best(entry, 'Why People Obey the Law', [work('Why People Obey the Law', ['Meares'], 1998), work('Why People Obey the Law', ['Tyler'], 2006)])
  assert.equal(found?.work.authors[0], 'Tyler')
})

test('laws, court cases and references back are told apart from published work', () => {
  for (const law of ['Social Security (Administration) Act 1999 (Cth) s 42AF(2)(d).', 'Minister for Immigration and Citizenship v SZMDS (2010) 240 CLR 611', '42 U.S.C. § 1983', '42 U.S.C.300aa-27.', 'Amato v Commonwealth [2021] FCA 1019', 'Regulation (EU) 2016/679', 'Patient Protection and Affordable Care Act of 2010', 'Social Security (Administration) (Non-Compliance) Determination 2018 (No 1) (Cth)']) assert.ok(isLaw(law), law)
  for (const other of ['Tyler TR. Why People Obey the Law. Princeton University Press; 2006.', 'Karen Yeung, ‘Algorithmic Regulation: A Critical Interrogation’ (2018) 12(4) Regulation & Governance 505']) {
    assert.ok(!isLaw(other), other)
    assert.ok(isPublished(other), other)
  }
  for (const other of ['Christine Parker (ed), Explaining Compliance: Business Responses to Regulation (Edward Elgar Publishing, 2011)', 'Roger Brownsword, Law 3.0: Rules, Regulation, and Technology (Routledge, 2020)', 'New South Wales Government, Our Approach to Work Health and Safety Regulation (Report, January 2023)']) assert.ok(!isLaw(other), other)
  assert.ok(isPublished('Neuman, J. (2011). Prevalence of conflicts of interest among panel members. BMJ, 343, d5621.'))
  assert.ok(!isPublished('SafeWork NSW, Our Approach to Work Health and Safety Regulation (2018).'))
  for (const back of ['Crawford (n 48) 47.', 'See also Carney, above n 12, 45.', 'Citron, supra note 9, at 1250.', 'Ibid, Above n (41), Table 19. Caseload by Employment Services Program of the whole country.']) assert.ok(isBackReference(back), back)
  for (const other of ['ID cards are checked at the door.', 'Above all, the office has to answer.', 'See note to Table 5.', 'Lisa Burton Crawford, The Rule of Law (Federation Press, 2021) 47 (n 12).', 'Staff told us this in person.', 'N 95 masks, World Health Organization, Geneva']) assert.ok(!isBackReference(other), other)
  assert.ok(isBackReference('Ibid 12.') && isBackReference('See above n 41.') && !isBackReference('Ibid, but compare the longer account in Tyler, Why People Obey the Law, Princeton 2006, page 12'))
})
