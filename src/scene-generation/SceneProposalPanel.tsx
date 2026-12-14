import { useEffect, useId, useMemo, useState } from 'react'
import { dungeonLevels, type DungeonMap } from '../../shared/dungeon'
import { isScenery } from '../../shared/scenery'
import { generationOptionsSchema, type GenerationOptions } from '../../shared/generator'
import { sceneGenerationSpecSchema, type SceneGenerationResult } from '../../shared/sceneGeneration'
import { Button } from '../ui'
import { seededProposal } from './presets'
import { SceneProposalWorkflow, type SceneProposalAuthority } from './workflow'

export default function SceneProposalPanel({ options, authority, onPreview, source, disabled, hasAssetLibrary }: {
  options: GenerationOptions
  authority?: SceneProposalAuthority
  onPreview: (result: SceneGenerationResult | null) => void
  source?: { id: string; revision: number; name: string; load: () => Promise<DungeonMap> }
  disabled?: boolean
  hasAssetLibrary?: boolean
}) {
  const workflow = useMemo(() => authority ? new SceneProposalWorkflow(authority) : null, [authority])
  const draftId = useId()
  useEffect(() => () => workflow?.cancel(), [workflow])
  const [accepting, setAccepting] = useState(false)
  const [draft, setDraft] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  const [hasPreview, setHasPreview] = useState(false), [variantName, setVariantName] = useState('')
  const [variant, setVariant] = useState(false)
  const cancel = () => { workflow?.cancel(); setHasPreview(false); onPreview(null) }
  const update = (value: string) => { cancel(); setDraft(value); setMessage('') }
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage('')
    try { await action() } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) }
  }
  const previewScene = (customDraft?: string) => void run(async () => {
    if (!workflow) return
    cancel()
    const input = customDraft === undefined
      ? seededProposal(generationOptionsSchema.parse(options))
      : sceneGenerationSpecSchema.parse(JSON.parse(customDraft))
    if (input.source.kind === 'variant' && !source) throw new Error('Generate a new scene. Existing template variants are unavailable.')
    setVariant(input.source.kind === 'variant')
    const preview = await workflow.generate(input)
    if (preview) {
      onPreview(preview.result)
      setHasPreview(true)
      const { document, diagnostics } = preview.result
      const models = dungeonLevels(document).reduce((count, level) => count + level.props.filter(isScenery).length, 0)
      const lights = document.lighting?.sources?.length ?? 0
      const effects = document.environmentalEffects?.effects.length ?? 0
      const fallback = diagnostics.some(diagnostic => diagnostic.code === 'asset-fallback')
      const limited = diagnostics.some(diagnostic => diagnostic.code !== 'asset-fallback')
      const summary = `Scene preview ready. Library models: ${models}. Lights: ${lights}. Effects: ${effects}.`
      setMessage([summary, fallback && 'Built-in scenery fills in where library models are unavailable or do not fit.',
        limited && 'Some decoration was omitted to stay within the scene limits.'].filter(Boolean).join(' '))
    }
  })
  return <details className="map-generation-details scene-proposal-panel"><summary>Generate decorated scene</summary>
    <div className="map-generation-fields">
      <p>Uses the dungeon settings above to add scenery, lights and effects. {hasAssetLibrary ? 'Scenery matches your library by model name or tag.' : 'Local mode uses built-in scenery.'}</p>
      {message && <p role="status">{message}</p>}
      <fieldset disabled={busy || disabled} className="map-generation-fields">
        <legend className="visually-hidden">Scene preview controls</legend>
        {!hasPreview && <Button className="map-generation-action" disabled={!workflow} onClick={() => previewScene()}>{busy ? 'Preparing scene…' : 'Preview scene'}</Button>}
        {variant && hasPreview && authority?.accept && <label>New variant name<input value={variantName} maxLength={150} onChange={e => setVariantName(e.target.value)} /></label>}
        {hasPreview && authority?.accept && <Button className="map-generation-action" disabled={variant && !variantName.trim()} onClick={() => void run(async () => {
          setAccepting(true)
          try {
            if (!await workflow!.accept(variantName)) return
            setHasPreview(false)
            onPreview(null)
            setMessage(variant ? 'Variant saved as a new template.' : 'Scene applied to this encounter. Use Save map to keep a reusable template.')
          } finally {
            setAccepting(false)
          }
        })}>{variant ? 'Accept and save new variant' : 'Use this scene'}</Button>}
        <details className="map-generation-details">
          <summary>Advanced scene options</summary>
          <div className="map-generation-fields">
            <Button onClick={() => void run(async () => update(JSON.stringify(seededProposal(generationOptionsSchema.parse(options)), null, 2)))}>Copy dungeon settings to proposal</Button>
            {authority?.accept && source && <Button onClick={() => void run(async () => {
              const document = await source.load(), floors = dungeonLevels(document)
              const proposal = sceneGenerationSpecSchema.parse({ ...seededProposal({ ...options, width: document.width, height: document.height }),
                source: { kind: 'variant', templateId: source.id, revision: source.revision },
                floors: floors.map(f => ({ id: f.id, elevationFeet: f.elevationFeet })), transitions: document.transitions ?? [], fog: 'preserve' })
              update(JSON.stringify(proposal, null, 2))
              setVariant(true)
              setVariantName(`${source.name} variant`.slice(0, 150))
            })}>Use selected template as variant</Button>}
            <label htmlFor={draftId}>Structured scene proposal</label>
            <textarea id={draftId} rows={8} value={draft} onChange={e => update(e.target.value)} />
            <Button disabled={!workflow || !draft.trim()} onClick={() => previewScene(draft)}>Preview custom proposal</Button>
          </div>
        </details>
      </fieldset>
      {(hasPreview || busy) && <Button disabled={accepting} onClick={() => {cancel(); setMessage('')}}>Cancel scene preview</Button>}
    </div>
  </details>
}
