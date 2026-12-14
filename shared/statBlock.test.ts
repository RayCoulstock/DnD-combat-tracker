import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combatantSchema } from './domain.ts'
import { parseStatBlock } from './statBlock.js'

test('multiline 2024 copy imports the stats and each named feature', () => {
  const creature = combatantSchema.parse(parseStatBlock(
    'Cinder Warden\nLarge elemental, neutral\nAC: 17  Initiative +4 (14)\nHP: 120 (16d10 + 32)\nSpeed: 35 ft., fly 45 ft.\nSTR\n19 +4 +7\nDEX\n18 +4 +4\nCON\n15 +2 +5\nINT\n8 -1 -1\nWIS\n12 +1 +1\nCHA\n7 -2 -2\nTraits\n**Ash Skin.** Its hide emits heat.\nActions\n**Cinder Sweep (Recharge 5–6).** Melee Attack Roll: +7, reach 10 ft. Hit: 15 fire damage.\n**Stone Fist.** Hit: 8 bludgeoning damage.\nBonus Actions\n**Drift.** The warden moves 10 feet.\nLegendary Actions\n**Open the Gates.** The warden moves up to its Speed.',
    '', 'enemy',
  ))
  assert.deepEqual([creature.name, creature.ac, creature.hp, creature.initiative, creature.speed], ['Cinder Warden', 17, 120, 14, '35 ft., fly 45 ft.'])
  assert.deepEqual(creature.saves.map(([, value]) => value), [19, 18, 15, 8, 12, 7])
  assert.deepEqual(creature.actions.map(({ name, category }) => [name, category]), [
    ['Ash Skin', 'Traits'], ['Cinder Sweep (Recharge 5-6)', 'Actions'], ['Stone Fist', 'Actions'],
    ['Drift', 'Bonus Actions'], ['Open the Gates', 'Legendary Actions'],
  ])
  assert.match(creature.actions[1].text, /Hit: 15 fire damage/)
})

test('2014 header, horizontal ability table and unlabelled traits are recognized', () => {
  const creature = parseStatBlock('River Scout\nSmall humanoid\nArmor Class 15\nHit Points 22\nSpeed 30 ft.\nSTR DEX CON INT WIS CHA\n8 (-1) 16 (+3) 14 (+2) 10 (+0) 12 (+1) 9 (-1)\nSaving Throws Dex +5\nChallenge 1/2 (100 XP)\nQuick Step. The scout can move silently.\nActions\nSling. Hit: 5 damage.', 0, 'enemy')
  assert.equal(creature.initiative, 0)
  assert.deepEqual(creature.saves.map(([, value]) => value), [8, 16, 14, 10, 12, 9])
  assert.deepEqual(creature.actions.map(({ name }) => name), ['Quick Step', 'Sling'])
})
