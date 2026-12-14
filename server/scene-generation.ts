import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import { DomainError } from '../shared/domain.ts'
import { effectPresetIds } from '../shared/environmentalEffects.ts'
import { normalizeSceneManifest, type ScenePreview, type SceneGenerationSpec } from '../shared/sceneGeneration.ts'
import { coordinateSceneGeneration } from '../shared/sceneGenerationCoordinator.ts'

export async function realizeEncounterScene(
  db: PoolClient, ownerId: string, encounterId: string, mapRevision: number, spec: SceneGenerationSpec,
): Promise<ScenePreview & { fingerprint: string }> {
  if (spec.source.kind !== 'seeded') throw new DomainError('INVALID', 'Generate a new scene. Existing template variants are unavailable.')
  const tags = new Set(spec.zones.flatMap(zone => zone.dressing.map(item => item.tag.toLowerCase())))
  const rows = tags.size ? (await db.query<{ id: string; revision: number; name: string; tags: string[] }>(
    `SELECT id,revision,name,tags FROM assets_3d
       WHERE owner_id=$1 AND upload_status='ready' AND validation_status='valid'
         AND category IN ('furniture','terrain','decoration','architecture')
         AND NOT (presentation ? 'architecture')
         AND EXISTS (SELECT 1 FROM unnest($2::text[]) AS wanted(tag)
           WHERE tag = lower(name) OR tag = ANY(regexp_split_to_array(lower(name), '[^[:alnum:]]+'))
              OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(tags) AS a(value) WHERE lower(value) = tag))
       ORDER BY id LIMIT 1000 FOR SHARE`, [ownerId, [...tags]],
  )).rows : []
  // Generated scenery is fitted to one cell by the renderer. Reserve the whole
  // cell as blocking when checking routes, independently of library metadata.
  const manifest = normalizeSceneManifest({
    version: 1, effects: effectPresetIds,
    assets: rows.map(row => ({
      id: row.id, revision: row.revision, footprint: { width: 1, height: 1 }, blocking: true,
      tags: [...new Set([...row.tags, row.name, ...row.name.toLowerCase().split(/[^a-z0-9]+/)]
        .map(tag => tag.toLowerCase()).filter(tag => tags.has(tag)))].slice(0, 20),
    })),
  })
  try {
    const result = coordinateSceneGeneration(spec, { manifest })
    const fingerprint = createHash('sha256').update(JSON.stringify({ encounterId, mapRevision, spec, manifest, result })).digest('hex')
    return { ...result, fingerprint, encounterId, mapRevision }
  } catch (error) {
    throw new DomainError('INVALID', (error as Error).message)
  }
}
