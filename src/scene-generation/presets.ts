import { sceneGenerationSpecSchema, type SceneGenerationSpec } from '../../shared/sceneGeneration'
import { generationOptionsSchema, type GenerationOptions } from '../../shared/generator'
import { lightingTemplates } from '../../shared/lighting'

export const generationPresets = [
  { id: 'dungeon', name: 'Stone dungeon', options: { width: 24, height: 24, roomCount: 6, minRoomSize: 4, maxRoomSize: 7, theme: 'stone-dungeon' } },
  { id: 'cavern', name: 'Cavern expedition', options: { width: 30, height: 26, roomCount: 5, minRoomSize: 4, maxRoomSize: 8, theme: 'cavern' } },
  { id: 'outpost', name: 'Mining outpost', options: { width: 28, height: 24, roomCount: 6, minRoomSize: 3, maxRoomSize: 6, theme: 'mining-outpost' } },
  { id: 'forge', name: 'Dwarven forge', options: { width: 30, height: 26, roomCount: 5, minRoomSize: 4, maxRoomSize: 8, theme: 'dwarven-forge' } },
  { id: 'crypt', name: 'Haunted crypt', options: { width: 26, height: 24, roomCount: 5, minRoomSize: 4, maxRoomSize: 7, theme: 'haunted-crypt' } },
  { id: 'ruins', name: 'Forest ruins', options: { width: 32, height: 28, roomCount: 6, minRoomSize: 4, maxRoomSize: 8, theme: 'forest-ruins' } },
  { id: 'sanctum', name: 'Arcane sanctum', options: { width: 28, height: 28, roomCount: 5, minRoomSize: 4, maxRoomSize: 8, theme: 'arcane-sanctum' } },
] as const
export const themeNames: Record<GenerationOptions['theme'], string> = {
  'stone-dungeon': 'Stone dungeon', cavern: 'Cavern', 'mining-outpost': 'Mining outpost',
  'dwarven-forge': 'Dwarven forge', 'haunted-crypt': 'Haunted crypt', 'forest-ruins': 'Forest ruins', 'arcane-sanctum': 'Arcane sanctum',
}

type Zone = SceneGenerationSpec['zones'][number]
const decoration: Record<GenerationOptions['theme'], {
  dressing: Zone['dressing']; effects: Zone['effects']; material: Zone['material']; purpose: Zone['purpose']; lighting: string
}> = {
  'stone-dungeon': { dressing: [{ tag: 'crate', fallback: 'crate', density: 'balanced' }], effects: ['brazier-flame'], material: 'stone', purpose: 'storage', lighting: 'Torchlit dungeon' },
  cavern: { dressing: [{ tag: 'rock', fallback: 'rock', density: 'sparse' }], effects: ['small-flame', 'cavern-mist'], material: 'dirt', purpose: 'habitation', lighting: 'Torchlit dungeon' },
  'mining-outpost': { dressing: [{ tag: 'crate', fallback: 'crate', density: 'sparse' }, { tag: 'anvil', fallback: 'anvil', density: 'sparse' }], effects: ['small-flame', 'drifting-smoke'], material: 'wood', purpose: 'workshop', lighting: 'Torchlit dungeon' },
  'dwarven-forge': { dressing: [{ tag: 'anvil', fallback: 'anvil', density: 'sparse' }, { tag: 'brazier', fallback: 'brazier', density: 'sparse' }], effects: ['brazier-flame', 'falling-sparks'], material: 'stone', purpose: 'workshop', lighting: 'Torchlit dungeon' },
  'haunted-crypt': { dressing: [{ tag: 'sarcophagus', fallback: 'chest', density: 'sparse' }], effects: ['small-flame', 'ground-mist'], material: 'stone', purpose: 'ritual', lighting: 'Night' },
  'forest-ruins': { dressing: [{ tag: 'pillar', fallback: 'pillar', density: 'sparse' }], effects: ['fey-portal', 'floating-motes'], material: 'grass', purpose: 'ritual', lighting: 'Overcast' },
  'arcane-sanctum': { dressing: [{ tag: 'altar', fallback: 'table', density: 'sparse' }], effects: ['glowing-runes', 'magical-motes'], material: 'stone', purpose: 'ritual', lighting: 'Magical atmosphere' },
}
export function presetOptions(id: string, seed: string): GenerationOptions {
  const preset = generationPresets.find(p => p.id === id)
  if (!preset) throw new Error('Choose a generation preset.')
  return generationOptionsSchema.parse({ ...preset.options, seed })
}
export function seededProposal(options: GenerationOptions): SceneGenerationSpec {
  const { dressing, effects, material, purpose, lighting } = decoration[options.theme]
  const zones = Array.from({ length: Math.min(options.roomCount, 4) }, (_, roomIndex) => ({
    id: `featured-room-${roomIndex + 1}`, floorId: 'ground', roomIndex, purpose, material, dressing,
    effects: roomIndex === 0 ? effects : effects.slice(0, 1),
  }))
  return sceneGenerationSpecSchema.parse({ version: 1, mode: 'scene-v1', options, source: { kind: 'seeded' }, floors: [{ id: 'ground', elevationFeet: 0 }], zones, transitions: [], budget: { scenery: 40, effects: 8, lights: 4, shadowLights: 0 }, environment: lightingTemplates[lighting], fog: 'concealed' })
}
