const headings = ['Legendary Actions', 'Bonus Actions', 'Lair Actions', 'Mythic Actions', 'Special Traits', 'Traits', 'Actions', 'Reactions']
const abilities = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']
const size = '(?:Tiny|Small|Medium|Large|Huge|Gargantuan)'
const label = (value, field) => value.match(new RegExp('\\b(?:' + field + ')\\s*:?\\s*(\\d[\\d,]*)', 'i'))?.[1]
const number = (value, fallback) => value === undefined ? fallback : Number(value.replaceAll(',', ''))

function findSections(text) {
  const names = headings.join('|')
  const lines = [...text.matchAll(new RegExp('^[ \\t]*(' + names + ')[ \\t]*:?[ \\t]*(?=\\n|$)', 'gim'))]
  const matches = lines.length ? lines : [...text.matchAll(new RegExp('(?:^|\\s)(' + names + ')\\s*:?\\s+(?=[A-Z])', 'g'))]
  return matches.map((match, i) => ({
    heading: headings.find(heading => heading.toLowerCase() === match[1].toLowerCase()),
    body: text.slice(match.index + match[0].length, matches[i + 1]?.index).trim(),
    start: match.index,
  }))
}

function parseFeatures(body, category) {
  // Preserve pasted paragraphs. The second pattern handles a flattened copy.
  const lineTitle = /(?:^|\n)[ \t]*([-–•] ?)?([A-Z][^.!?\n]{0,100}?)\.(?:[ \t]+|(?=\n|$))/g
  const inlineTitle = /(?:^|\.\s+)([A-Z][\w’'-]*(?:\s+(?:and|or|of|the|to|[A-Z][\w’':-]*))*(?:\s*\([^.\n]{1,45}\))?)\.\s+/g
  const readTitles = (pattern, group) => [...body.matchAll(pattern)]
    .filter(match => !/^(?:Hit|Miss|Failure|Success|First Failure|Second Failure|Failure or Success)$/i.test(match[group]))
    .map(match => ({ name: match[group].trim(), start: match.index + Number(match[0].startsWith('.')), end: match.index + match[0].length }))
  const lines = readTitles(lineTitle, 2).filter(title => /^(?:[A-Z][\w’'/-]*(?:\s+[\w’'/-]+)*)(?:\s*\([^()]+\))?$/.test(title.name) && title.name.split(' ').length < 10)
  const titles = lines.length > 1 ? lines : readTitles(inlineTitle, 1)
  return (titles.length ? titles : lines).map((title, index, all) => ({
    name: title.name, text: body.slice(title.end, all[index + 1]?.start).trim().replace(/\s+/g, ' '), category,
  })).filter(feature => feature.text)
}

export function parseStatBlock(text, initiative, side) {
  const cleaned = text.replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f]/g, ' ').replace(/[−–]/g, '-')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '').replace(/[*_]{1,3}([^*_\n]+)[*_]{1,3}/g, '$1')
    .replace(/\|/g, ' ').trim()
  const sections = findSections(cleaned)
  const header = cleaned.slice(0, sections[0]?.start)
  const normalized = header.replace(/\s+/g, ' ').trim()
  const identity = normalized.match(new RegExp('^(.+?)\\s+(' + size + '\\s+.+?)(?=\\s+(?:Armor Class|AC)\\s*:?\\s*\\d|$)', 'i'))
  const name = identity?.[1]?.replace(/^(.+?) \1$/i, '$1') || cleaned.split('\n').find(line => line.trim())?.trim() || 'Unknown Combatant'
  const role = identity?.[2]
  const hp = number(label(normalized, 'Hit Points?|HP'), 10)
  const tableHeader = new RegExp('\\b' + abilities.join('\\s+') + '\\b\\s+', 'i')
  const tableScores = normalized.split(tableHeader)[1]?.match(/^(?:\d+\s*\([+-]?\d+\)\s*){6}/)?.[0].match(/\d+(?=\s*\()/g)
  const scores = abilities.map((ability, index) => [ability, number(tableScores?.[index] ?? label(normalized, ability), 10)])
  const initiativeEntry = normalized.match(/\bInitiative\s*:?\s*([+-]?\d+)(?:\s*\(([+-]?\d+)\))?/i)
  const importedInitiative = initiativeEntry?.[2] ?? (initiativeEntry && (/^[+-]/.test(initiativeEntry[1]) ? 10 + Number(initiativeEntry[1]) : Number(initiativeEntry[1])))
  const tableSaves = abilities.flatMap(ability => {
    const row = normalized.match(new RegExp('\\b' + ability + '\\s+\\d+\\s+[+-]\\d+\\s+([+-]\\d+)', 'i'))
    return row ? [ability + ' ' + row[1]] : []
  })
  const details = [
    ['Saving Throws', normalized.match(/\bSaving Throws\s*:?\s+(.+?)(?=\s+(?:Skills|Damage|Resistances|Immunities|Senses|Languages|Challenge|CR)\b|$)/i)?.[1] ?? tableSaves.join(', ')],
    ['Skills', normalized.match(/\bSkills\s*:?\s+(.+?)(?=\s+(?:Damage|Resistances|Immunities|Senses|Languages|Challenge|CR)\b|$)/i)?.[1]],
    ['Senses', normalized.match(/\bSenses\s*:?\s+(.+?)(?=\s+(?:Languages|Challenge|CR)\b|$)/i)?.[1]],
    ['Languages', normalized.match(/\bLanguages\s*:?\s+(.+?)(?=\s+(?:Challenge|CR)\b|$)/i)?.[1]],
    ['Challenge', normalized.match(/\b(?:Challenge(?: Rating)?|CR)\s*:?\s+([\d/]+(?:\s+\([^)]*\))?)/i)?.[1]],
  ].filter(([, value]) => value)
  // Many 2014 blocks start traits immediately after the Challenge/XP line.
  const traits = !sections.some(section => ['Traits', 'Special Traits'].includes(section.heading))
    ? header.match(/\b(?:Challenge(?: Rating)?|CR)\s*:?\s+[\d/]+\s+\([\d,]+\s*XP\)[^\S\n]*\n([\s\S]+)/i)?.[1]
    : undefined
  const actions = [...parseFeatures(traits ?? '', 'Traits'), ...sections.flatMap(section => parseFeatures(section.body, section.heading === 'Special Traits' ? 'Traits' : section.heading))]

  return {
    id: Date.now(),
    initiative: Number(String(initiative ?? '').trim() || (importedInitiative ?? 10)),
    name,
    short: name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase(),
    role: role || (side === 'hero' ? 'Player character' : 'Creature'),
    side,
    hp,
    maxHp: hp,
    ac: number(label(normalized, 'Armor Class|AC'), 10),
    speed: normalized.match(/\bSpeed\s*:?\s+(.+?)(?=\s+(?:Mod|STR|Saving Throws|Skills|Senses|Languages|Challenge|CR)\b|$)/i)?.[1]?.trim() || '30 ft',
    conditions: [],
    saves: scores,
    details,
    actions: actions.length ? actions : [{ name: 'Imported stat block', text: 'No named traits or actions were found in this stat block.', category: 'Notes' }],
  }
}
