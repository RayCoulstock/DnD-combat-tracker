import GroupPresets from './GroupPresets'
import {CombatControls,TurnOrderMenu,ManualMoves} from './CombatControls'
import {nextTurn as nextCombatTurn,allegianceLabels} from '../shared/combatOrder'
import CombatantLibrary, { CampaignStateSave } from './CombatantLibrary'
import { parseStatBlock } from '../shared/statBlock.js'
import Modal from './Modal'
import {SessionBar} from './ApplicationShell'
import {Button,Drawer,Feedback,Menu,Popover,StatusPill,useConfirmation} from './ui'
import CombatantEditor from './CombatantEditor'
import {useWorkspacePreference} from './workspacePreferences'
import './tracker-workspace.css'
import { useMemo, useRef, useState } from 'react'
import { Check, HeartPulse, ImagePlus, Minus, Plus, RotateCcw, Shield, Skull, Sparkles, Swords, Upload, UserPlus, X } from 'lucide-react'
import MiniatureSettings from './MiniatureSettings'
import DungeonBuilder from './DungeonBuilder'
import { emptyHistory,dungeonLevels,primaryLevelId } from '../shared/dungeon'
import { generateDungeon } from '../shared/generator'
import { applyCommand, applyMapEdit, isMapEdit, commandSchema, importEncounter as readEncounter } from '../shared/domain'

const initialCombatants = [
  { id: 1, initiative: 18, name: 'Fenra Ashwood', short: 'FA', role: 'Half-elf ranger · Level 5', side: 'hero', hp: 37, maxHp: 45, ac: 15, speed: '30 ft', conditions: ['Poisoned'], saves: [['STR', 13], ['DEX', 18], ['CON', 14], ['INT', 10], ['WIS', 15], ['CHA', 11]], actions: [{ name: 'Longbow', text: 'Ranged Weapon Attack: +7 to hit, range 150/600 ft, one target. 1d8 + 4 piercing damage.' }, { name: "Hunter’s Mark", text: 'Bonus action · Mark a target for an extra 1d6 damage on each hit.' }] },
  { id: 2, initiative: 15, name: 'Goblin Boss', short: 'GB', role: 'Goblinoid · Leader', side: 'enemy', hp: 16, maxHp: 35, ac: 17, speed: '30 ft', conditions: [], saves: [['STR', 10], ['DEX', 14], ['CON', 10], ['INT', 10], ['WIS', 8], ['CHA', 10]], actions: [{ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit. 1d6 + 2 slashing damage.' }, { name: 'Redirect Attack', text: 'Reaction · Swap places with an adjacent goblin.' }] },
  { id: 3, initiative: 12, name: 'Goblin A', short: 'GA', role: 'Goblinoid · Minion', side: 'enemy', hp: 7, maxHp: 7, ac: 15, speed: '30 ft', conditions: [], saves: [['STR', 8], ['DEX', 14], ['CON', 10], ['INT', 10], ['WIS', 8], ['CHA', 8]], actions: [{ name: 'Shortbow', text: 'Ranged Weapon Attack: +4 to hit. 1d6 + 2 piercing damage.' }] },
  { id: 4, initiative: 9, name: 'Tomlin Brack', short: 'TB', role: 'Human wizard · Level 5', side: 'hero', hp: 0, maxHp: 28, ac: 12, speed: '30 ft', conditions: ['Unconscious'], saves: [['STR', 8], ['DEX', 14], ['CON', 12], ['INT', 18], ['WIS', 13], ['CHA', 10]], actions: [{ name: 'Fire Bolt', text: 'Ranged Spell Attack: +7 to hit. 2d10 fire damage.' }] },
  { id: 5, initiative: 7, name: 'Sir Colwyn', short: 'SC', role: 'Human paladin · Level 5', side: 'hero', hp: 33, maxHp: 50, ac: 18, speed: '30 ft', conditions: [], saves: [['STR', 17], ['DEX', 10], ['CON', 15], ['INT', 9], ['WIS', 12], ['CHA', 16]], actions: [{ name: 'Longsword', text: 'Melee Weapon Attack: +6 to hit. 1d8 + 3 slashing damage.' }, { name: 'Divine Smite', text: 'On hit · Expend a spell slot for 2d8 radiant damage.' }] },
]

const availableConditions = ['Blinded', 'Charmed', 'Frightened', 'Grappled', 'Poisoned', 'Prone', 'Stunned']
const exampleStatBlock = `Concavenator Large Beast (Theropod), Unaligned AC 14 (Scaly Skin) Initiative +4 (14) HP 56 (6d10 + 26) Speed 40 ft. Mod Save STR 16 +3 +3 DEX 14 +2 +2 CON 14 +2 +2 Mod Save INT 4 −3 −2 WIS 11 +0 +0 CHA 14 +2 +3 Skills Athletics +3, Intimidation +3, Stealth +3 Senses Passive Perception 12 Languages None CR 3 (XP 700; PB +2) Traits Mysterious Hump: Display. Concavenator has Advantage on Charisma checks. Mysterious Hump: Fatty Storage. Concavenator only needs to drink once per month. Muscular Forearms. Concavenator has Advantage on any check or Saving Throw to avoid the Grappled condition. Actions Combined Claw and Bite. Melee Attack Roll: +7, reach 5 ft., one target. Hit: 9 (2d6 + 2) Slashing damage plus 9 (2d6 + 2) Piercing damage. Reactions Mysterious Hump: Micro-thermoregulation. Trigger: Concavenator is hit by an attack or fails a Saving Throw. Response: Concavenator has Resistance to Cold or Fire damage until the end of the turn.`

function HealthBar({ value, max }) {
  const percent = Math.max(0, Math.min(100, (value / max) * 100))
  const tone = percent <= 25 ? 'critical' : percent <= 50 ? 'wounded' : 'healthy'
  return <div className="health-track"><span className={tone} style={{ width: `${percent}%` }} /></div>
}

const uniqueId = () => crypto.randomUUID()
const maxArtworkSize = 3 * 1024 * 1024

/** @param {{ chrome?: import('./ApplicationShell').TableChrome, assetScope?: string, multiplayer?: null | { snapshot: import('../shared/domain').Snapshot, connected: boolean, sendGroup: (command: import('../shared/groupPresets').GroupAdd,encounterId:string) => Promise<import('../shared/groupPresets').GroupInsertionResult>, send: (command: import('../shared/domain').GameCommand) => Promise<void>, library?: import('./DungeonBuilder').MapLibrary, csrf?: string, exportFile: () => Promise<import('../shared/domain').EncounterState> } }} props */
function App({ multiplayer = null, assetScope = undefined, chrome = undefined }) {
  const [{ encounter: localState, history: localHistory }, setLocal] = useState(() => ({ encounter: readEncounter({ version: 1, round: 3, activeId: 1, combatants: initialCombatants }), history: emptyHistory() }))
  const state = multiplayer?.snapshot.state ?? localState
  const { combatants, activeId, round, usedAbilities, battleMap } = state
  const [activeFloorId,setActiveFloorId]=useState('ground')
  const creationFloorId=state.dungeonMap&&dungeonLevels(state.dungeonMap).some(level=>level.id===activeFloorId)?activeFloorId:primaryLevelId(state.dungeonMap)
  const [groupPickerOpen,setGroupPickerOpen]=useState(false)
  const [combatantLibraryOpen,setCombatantLibraryOpen]=useState(false)
  const [libraryInitial,setLibraryInitial]=useState(undefined)
  const [campaignSaveOpen,setCampaignSaveOpen]=useState(false)
  const [pendingLibrary,setPendingLibrary]=useState(null)
  const [miniatureOpen, setMiniatureOpen] = useState(false)
  const [selectedId, setSelectedId] = useState(1)
  const [amount, setAmount] = useState('')
  const [showAddCombatant, setShowAddCombatant] = useState(false)
  const [statBlock, setStatBlock] = useState('')
  const [newInitiative, setNewInitiative] = useState('')
  const [newSide, setNewSide] = useState('enemy')
  const [newQuantity, setNewQuantity] = useState('1')
  const [view, setView] = useState('tracker')
  const [rosterExpanded,setRosterExpanded]=useWorkspacePreference('tracker.rosterExpanded',true)
  const [editingCombatant,setEditingCombatant]=useState(false)
  const {confirm,confirmation}=useConfirmation()
  // One lazy workspace per table: hiding Tracker's map keeps its scene/drafts.
  const[lastMapView,setLastMapView]=useState(null)
  if(view!=='tracker'&&view!==lastMapView)setLastMapView(view)
  const mapEditing=(view==='tracker'?lastMapView:view)==='editor'
  const[seenTemplates,setSeenTemplates]=useState(chrome?.templatesRequest??0)
  if(chrome?.templatesRequest&&chrome.templatesRequest!==seenTemplates){setSeenTemplates(chrome.templatesRequest);setView('editor')}
  const [fileMessage, setFileMessage] = useState(null)
  const encounterInputRef = useRef(null)
  const artworkInputRef = useRef(null)
  const selected = combatants.find((item) => item.id === selectedId) ?? combatants[0] ?? null
  const heroesStanding = useMemo(() => combatants.filter((c) => c.side === 'hero' && c.hp > 0).length, [combatants])

  const canChange = !multiplayer || multiplayer.connected
  const send = async (input) => {
    if (!canChange) throw new Error('Reconnect before changing the encounter.')
    const parsedCommand = commandSchema.parse(input)
    const command = !multiplayer && parsedCommand.type === 'map.generate' ? { type: 'map.load', document: generateDungeon(parsedCommand.options) } : parsedCommand
    if (multiplayer) await multiplayer.send(command)
    else if (isMapEdit(command)) {
      const result = applyMapEdit(localState, { role: 'dm', id: 'local' }, command, localHistory)
      setLocal({ encounter: { ...result.state, mapRevision: (localState.mapRevision ?? 0) + 1 }, history: result.history })
    } else setLocal({ encounter: applyCommand(localState, { role: 'dm', id: 'local' }, command), history: command.type === 'encounter.restore' || command.type === 'encounter.clear' ? emptyHistory() : localHistory })
  }
  const perform = input => { void send(input).catch(error => setFileMessage({ tone: 'error', text: error.message })) }
  const adjustHp = (direction) => {
    const parsed = Number.parseInt(amount, 10)
    if (!selected || !parsed || parsed < 1) return
    perform({ type: 'combatant.hp.update', combatantId: selected.id, hp: Math.max(0, Math.min(selected.maxHp, selected.hp + parsed * direction)) })
    setAmount('')
  }
  const nextTurn = () => {
    if (!combatants.length || !canChange) return
    const next=nextCombatTurn(state).activeId
    perform({type:'initiative.next'});setSelectedId(next)
  }
  const toggleCondition = (condition) => {
    if (selected) perform({ type: 'combatant.conditions', combatantId: selected.id, conditions: selected.conditions.includes(condition) ? selected.conditions.filter(c => c !== condition) : [...selected.conditions, condition] })
  }
  const toggleAbility = (ability) => {
    if (selected) perform({ type: 'ability.toggle', combatantId: selected.id, key: `${selected.id}:${ability.category}:${ability.name}` })
  }
  const addCombatant = (event) => {
    event.preventDefault()
    if (!statBlock.trim()) return
    const parsed = parseStatBlock(statBlock, newInitiative, newSide)
    const quantity = Math.max(1, Math.min(20, Number(newQuantity) || 1))
    const additions = Array.from({ length: quantity }, (_, index) => ({ ...parsed, id: uniqueId(), name: quantity > 1 ? `${parsed.name} ${index + 1}` : parsed.name }))
    perform({ type: 'combatant.add', floorId:creationFloorId, combatants: additions })
    setSelectedId(additions[0].id); setStatBlock(''); setNewInitiative(''); setNewQuantity('1'); setShowAddCombatant(false)
  }
  const duplicateCombatant = () => {
    if (!selected) return
    const duplicate = { ...selected, id: uniqueId(), name: `${selected.name} Copy` }
    perform({ type: 'combatant.add', floorId:creationFloorId, combatants: [duplicate] }); setSelectedId(duplicate.id)
  }
  const removeCombatant = async () => { if (selected&&await confirm('Remove combatant',`Remove ${selected.name} from this encounter? Library definitions and campaign state remain available.`,'Remove')) perform({ type: 'combatant.remove', combatantId: selected.id }) }
  const clearEncounter = async () => { if (await confirm('Clear encounter','Clear this encounter, including all combatants, map, positions and combat state?','Clear encounter')) perform({ type: 'encounter.clear' }) }
  const exportEncounter = async () => {
    try {
      const encounter = multiplayer ? await multiplayer.exportFile() : state
      const blob = new Blob([JSON.stringify({ ...encounter, selectedId, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob); const link = document.createElement('a')
      link.href = url; link.download = `encounter-ledger-round-${round}.json`; link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setFileMessage({ tone: 'success', text: 'Encounter exported.' })
    } catch (error) { setFileMessage({ tone: 'error', text: error.message }) }
  }
  const importEncounter = async (event) => {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file) return
    try { perform({ type: 'encounter.restore', file: readEncounter(JSON.parse(await file.text())) }) }
    catch { setFileMessage({ tone: 'error', text: 'This is not a supported Encounter Ledger file.' }) }
  }
  const updateArtwork = (event) => {
    const file = event.target.files?.[0]; event.target.value = ''
    if (!file || !selected) return
    if (!/^image\/[a-z0-9.+-]{1,80}$/.test(file.type) || file.size > maxArtworkSize) {
      setFileMessage({ tone: 'error', text: 'Choose an image smaller than 3 MB.' }); return
    }
    const reader = new FileReader()
    reader.onload = () => perform({ type: 'combatant.edit', combatantId: selected.id, combatant: { ...selected, artwork: reader.result } })
    reader.onerror = () => setFileMessage({ tone: 'error', text: 'Could not read that image.' })
    reader.readAsDataURL(file)
  }
  const removeArtwork = () => { if (selected) perform({ type: 'combatant.edit', combatantId: selected.id, combatant: { ...selected, artwork: undefined } }) }
  const moveToken = (combatantId, destination) => perform({ type: 'token.move', combatantId, destination })
  const mapSettings = patch => perform({ type: 'map.settings', showGrid: battleMap.showGrid, showLabels: battleMap.showLabels, ...patch })

  const conditionOptions=<div className="condition-menu">{availableConditions.map(condition=><Button aria-pressed={selected?.conditions.includes(condition)} disabled={!canChange} onClick={()=>toggleCondition(condition)} key={condition}>{condition}{selected?.conditions.includes(condition)&&' ✓'}</Button>)}</div>
  const openLibrary=()=>{setLibraryInitial(undefined);setCombatantLibraryOpen(true)}
  const entityItems = selected ? [
    ...(multiplayer?.library?[
      {id:'model',label:'Assign 3D Miniature',onSelect:()=>setMiniatureOpen(true),disabled:!canChange},
      {id:'library',label:'Save selected combatant to library',onSelect:()=>{setLibraryInitial(selected);setCombatantLibraryOpen(true)},disabled:!canChange},
      ...(selected.sourceLibraryId&&selected.persistentIdentity?[{id:'campaign',label:'Save to Campaign',onSelect:()=>setCampaignSaveOpen(true),disabled:!canChange}]:[])
    ]:[]),
    {id:'edit',label:'Edit combatant',onSelect:()=>setEditingCombatant(true),disabled:!canChange},
    {id:'duplicate',label:'Duplicate combatant',onSelect:duplicateCombatant,disabled:!canChange},
    {id:'art',label:'Add or change character art',onSelect:()=>artworkInputRef.current?.click(),disabled:!canChange},
    ...(selected.artwork?[{id:'remove-art',label:'Remove character art',onSelect:removeArtwork,disabled:!canChange}]:[]),
    {id:'remove',label:'Remove combatant',onSelect:()=>void removeCombatant(),disabled:!canChange,danger:true,group:'Danger'}
  ] : []
  const entityMenu = entityItems.length ? <Menu className="ledger-entity-menu" label="Combatant actions" triggerContent={<>···<span className="visually-hidden"> {selected.name}</span></>} items={entityItems}/> : null
  return (
    <main className={`app-shell ${!canChange ? 'game-disconnected' : ''}`}>
      {confirmation}
      {selected&&<Drawer open={editingCombatant} title="Edit combatant" onClose={()=>setEditingCombatant(false)}><CombatantEditor key={selected.id} combatant={selected} send={send} connected={canChange} onSaved={()=>setEditingCombatant(false)}/></Drawer>}
      <SessionBar round={round} state={chrome?.sessionState??(multiplayer?'Inactive':'Local')} view={view} onView={next=>{setView(next);if(next!=='tracker')window.dispatchEvent(new Event('ledger:map-open'))}} players={chrome?.players}
        items={[...(chrome?.sessionItems??[]).filter(item=>!item.danger),{id:'import',label:'Import encounter',group:'Encounter data',disabled:!canChange,onSelect:()=>encounterInputRef.current?.click()},{id:'export',label:'Export encounter',onSelect:exportEncounter},...(chrome?.sessionItems??[]).filter(item=>item.danger),{id:'clear',label:'Clear encounter',group:'Danger',danger:true,disabled:!canChange||!combatants.length,onSelect:clearEncounter}]}
        add={()=>setShowAddCombatant(true)} next={nextTurn} groups={multiplayer?.library?()=>setGroupPickerOpen(true):undefined} canChange={canChange} hasCombatants={combatants.length>0} library={multiplayer?.library?openLibrary:undefined}>
        {chrome?.context??<strong className="ledger-context-name">{multiplayer?.snapshot.name??'Local encounter'}</strong>}
      </SessionBar>

      {campaignSaveOpen&&multiplayer?.library&&selected&&<Modal className="ledger-state-dialog" label="Save to Campaign" onClose={()=>setCampaignSaveOpen(false)}><Button onClick={()=>setCampaignSaveOpen(false)}>Close campaign state</Button><CampaignStateSave key={selected.id} api={multiplayer.library.api} snapshot={multiplayer.snapshot} combatant={selected} send={send}/></Modal>}
      {(combatantLibraryOpen||chrome?.libraryOpen)&&multiplayer?.library&&<CombatantLibrary api={multiplayer.library.api} csrf={multiplayer.csrf??''} snapshot={multiplayer.snapshot} initial={chrome?.libraryOpen?undefined:libraryInitial} send={send} onClose={()=>{setCombatantLibraryOpen(false);chrome?.closeLibrary?.()}} onAdd={async(entry,useSavedState,allowDuplicate,place)=>{
        const command={type:'library.add',entryId:entry.id,instanceId:uniqueId(),useSavedState,allowDuplicate}
        if(place){setPendingLibrary({command,encounterId:multiplayer.snapshot.encounterId,name:entry.name});setView('map');window.dispatchEvent(new Event('ledger:map-open'))}
        else await send({...command,floorId:creationFloorId})
        setCombatantLibraryOpen(false);chrome?.closeLibrary?.()
      }}/>}

      {groupPickerOpen&&multiplayer?.library&&<GroupPresets key={multiplayer.snapshot.encounterId} mode="insert" api={multiplayer.library.api} snapshot={multiplayer.snapshot} campaignId={multiplayer.snapshot.campaignId} floorId={creationFloorId} connected={canChange} onInsert={command=>multiplayer.sendGroup(command,multiplayer.snapshot.encounterId)} onClose={()=>setGroupPickerOpen(false)}/>}
      {miniatureOpen && multiplayer?.library && selected && <MiniatureSettings key={`${multiplayer.snapshot.encounterId}:${selected.id}`} combatant={selected} api={multiplayer.library.api} csrf={multiplayer.csrf ?? ''} send={send} connected={canChange} onClose={() => setMiniatureOpen(false)} />}
      <input ref={encounterInputRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={importEncounter} />
      <input ref={artworkInputRef} className="visually-hidden" type="file" accept="image/*" onChange={updateArtwork} />
      {fileMessage && <div className="ledger-floating-message"><Feedback error={fileMessage.tone==='error'} onDismiss={()=>setFileMessage(null)}>{fileMessage.text}</Feedback></div>}

      <div className="ledger-retained-map" hidden={view==='tracker'}>{lastMapView!==null&&<DungeonBuilder visible={view!=='tracker'&&chrome?.visible!==false} templatesRequest={chrome?.templatesRequest} state={state} editing={mapEditing} connected={canChange} send={send} library={multiplayer?.library} battlefield={{ turnOrder:state.turnOrder,combatControlState:state,keyboardActive:chrome?.visible!==false&&view!=='tracker', combatantActions:entityMenu, onDuplicateCombatant:duplicateCombatant, onRemoveCombatant:()=>void removeCombatant(), placementHint:pendingLibrary&&pendingLibrary.encounterId===multiplayer?.snapshot.encounterId?<><span>Click a square on the active floor to place {pendingLibrary.name}.</span><Button onClick={()=>setPendingLibrary(null)}>Cancel placement</Button></>:undefined, combatantDetails:selected?<><CombatControls combatant={selected} send={send} connected={canChange}/><ManualMoves combatant={selected} state={state} send={send} connected={canChange}/><div className="hp-controls"><div className="amount"><Button aria-label="Decrease HP amount" onClick={() => setAmount(String(Math.max(0, (Number(amount) || 0) - 1)))}><Minus size={15} /></Button><input aria-label="Map hit point amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Amount" inputMode="numeric" /><Button aria-label="Increase HP amount" onClick={() => setAmount(String((Number(amount) || 0) + 1))}><Plus size={15} /></Button></div><Button variant="danger" className="damage" disabled={!canChange} onClick={() => adjustHp(-1)}>Damage</Button><Button className="heal" disabled={!canChange} onClick={() => adjustHp(1)}>Heal</Button></div><div className="conditions-block"><span className="section-label">CONDITIONS</span><div className="chips">{selected.conditions.length === 0 && <span className="no-condition">No active conditions</span>}{selected.conditions.map((condition) => <Button className={`chip ${condition.toLowerCase()}`} disabled={!canChange} onClick={() => toggleCondition(condition)} key={condition}>{condition}<X size={13} /></Button>)}<Popover label="Add condition">{conditionOptions}</Popover></div></div></>:undefined, onPlaceSquare:pendingLibrary&&pendingLibrary.encounterId===multiplayer?.snapshot.encounterId?async(destination,floorId)=>{try{await send({...pendingLibrary.command,floorId:floorId??creationFloorId,destination});setSelectedId(pendingLibrary.command.instanceId);setPendingLibrary(null)}catch(error){setFileMessage({tone:'error',text:error.message})}}:undefined, editing:mapEditing,onToggleEditorMode:()=>setView(view==='editor'?'map':'editor'), onActiveLevelChange:setActiveFloorId, tactical: state.tactical ?? [], actor: multiplayer?.snapshot.actor ?? {id:'local',role:'dm'}, onCommand:send, connected:canChange, onAppearance:multiplayer?.library?()=>setMiniatureOpen(true):undefined, assetScope: multiplayer?.snapshot.actor.id ?? assetScope, assetContext: multiplayer ? { campaignId: multiplayer.snapshot.campaignId, encounterId: multiplayer.snapshot.encounterId } : undefined, combatants, round, selectedId: selected?.id ?? null, activeId, onSelectToken: setSelectedId, onMoveToken: moveToken, onToggleGrid: () => mapSettings({ showGrid: !battleMap.showGrid }), onToggleLabels: () => mapSettings({ showLabels: !battleMap.showLabels }), onReturnToTracker: () => setView('tracker'), canMove: canChange }} />}</div><div className="workspace tracker-workspace" data-roster-expanded={rosterExpanded} hidden={view!=='tracker'} data-ui-zone="C">
        <aside className="initiative-panel" data-ui-zone="C1" aria-label="Initiative roster"><Button className="tracker-roster-toggle" aria-expanded={rosterExpanded} aria-label={rosterExpanded?'Collapse initiative roster':'Expand initiative roster'} onClick={()=>setRosterExpanded(!rosterExpanded)}>{rosterExpanded?'«':'»'}</Button>
          <div className="panel-heading"><div><span className="eyebrow">COMBAT QUEUE</span><h2>{state.turnOrder?.mode==='manual'?'Manual order':'Initiative order'}</h2></div><span className="count">{combatants.length}</span></div>
          <div className="tracker-order-menu"><TurnOrderMenu state={state} send={send} connected={canChange}/></div><div className="initiative-list">
            {combatants.map((item) => (
              <div className="initiative-row" key={item.id}><Button className={`initiative-item ${item.id === selected?.id ? 'selected' : ''} ${item.hp === 0 ? 'down' : ''}`} aria-label={`${item.name} · Initiative ${item.initiative}`} aria-description={`${allegianceLabels[item.side]}${item.id===activeId?' · Active turn':''}`} aria-pressed={item.id===selected?.id} aria-current={item.id===activeId?'step':undefined} title={`${item.name} · ${allegianceLabels[item.side]} · ${item.hp}/${item.maxHp} HP · Initiative ${item.initiative}${item.hp===0?' · Down':''}`} onClick={() => setSelectedId(item.id)}>
                <span className="init-number">{item.initiative}</span><span title={allegianceLabels[item.side]} className={`avatar ${item.side} ${item.artwork ? 'has-artwork' : ''}`}>{item.hp === 0 ? <Skull size={16} /> : item.artwork ? <img src={item.artwork} alt="" /> : item.short}</span>
                <span className="init-info"><span className="name-line">{item.name}{item.id === activeId && <i>ACTIVE</i>}</span><small className="combat-side-label">{allegianceLabels[item.side]}</small><span className="mini-hp"><HealthBar value={item.hp} max={item.maxHp} /></span></span>
              </Button><div className="initiative-row-controls"><CombatControls combatant={item} send={send} connected={canChange}/><ManualMoves combatant={item} state={state} send={send} connected={canChange}/></div></div>
            ))}
          </div>
          {!combatants.length && <div className="queue-empty"><UserPlus size={20} /><span>No combatants yet</span></div>}
          <div className="party-status"><HeartPulse size={18} /><div><strong>{heroesStanding} heroes standing</strong><span>{combatants.filter((item) => item.hp === 0).length} combatants down</span></div></div>
        </aside>

        <section className="content" data-ui-zone="C2" aria-label="Combatant sheet"><div className="tracker-sheet-tools"><Button aria-expanded={rosterExpanded} onClick={()=>setRosterExpanded(!rosterExpanded)}>{rosterExpanded?'Hide initiative roster':'Show initiative roster'}</Button><span>{state.turnOrder?.mode==='manual'?'Manual order':'Initiative order'} · {combatants.length} combatants · {heroesStanding} heroes standing · {combatants.filter(c=>c.hp===0).length} down</span></div>
          {!selected ? <div className="empty-encounter"><span className="empty-icon"><Swords size={28} /></span><span className="eyebrow">THE BATTLEFIELD IS QUIET</span><h2>Add your first combatant</h2><p>Paste a creature or hero stat block to begin building the initiative order.</p><Button variant="primary" className="primary" disabled={!canChange} onClick={() => setShowAddCombatant(true)}><Plus size={17} /> Add combatant</Button></div> : <>
          <article className="stat-card">
            <div className="stat-top">
              <Button aria-label={selected.artwork?`Change art for ${selected.name}`:`Add art for ${selected.name}`} className={`portrait ${selected.side} ${selected.artwork ? 'has-artwork' : ''}`} disabled={!canChange} onClick={() => artworkInputRef.current?.click()} title={selected.artwork ? 'Change character art' : 'Add character art'}>{selected.artwork ? <img src={selected.artwork} alt={`${selected.name} character art`} /> : selected.short}<span className="portrait-edit"><ImagePlus size={13} /></span></Button>
              <div className="identity"><span className="eyebrow">COMBATANT</span><div className="tracker-identity-pills"><StatusPill tone={selected.side==='hero'?'party':selected.side==='enemy'?'danger':'neutral'}>{selected.side==='hero'?'Ally':selected.side==='enemy'?'Enemy':'Neutral'}</StatusPill>{selected.miniature?.assetId&&<StatusPill>Miniature assigned</StatusPill>}{selected.sourceLibraryId&&<StatusPill>Linked to library</StatusPill>}</div><h2>{selected.name}</h2><p>{selected.role}</p></div>
              <div className="quick-stat"><Shield size={17} /><span>ARMOR CLASS<strong>{selected.ac}</strong></span></div>
              <div className="quick-stat"><span>SPD</span><span>SPEED<strong>{selected.speed}</strong></span></div>
              <div className="quick-stat"><span>INITIATIVE<strong>{selected.initiative}</strong></span></div>
              <div className="combatant-actions"><CombatControls combatant={selected} send={send} connected={canChange}/><ManualMoves combatant={selected} state={state} send={send} connected={canChange}/>{multiplayer?.library&&<><Button disabled={!canChange} onClick={()=>setMiniatureOpen(true)}>Miniature</Button><Button disabled={!canChange} onClick={()=>{setLibraryInitial(selected);setCombatantLibraryOpen(true)}}>Save to library</Button></>}{entityMenu}</div>
            </div>

            <div className="vitals">
              <div className="vitals-label"><span>HIT POINTS</span><strong>{selected.hp} <em>/ {selected.maxHp}</em></strong></div><HealthBar value={selected.hp} max={selected.maxHp} />
              <div className="hp-controls"><div className="amount"><Button aria-label="Decrease hit point amount" onClick={() => setAmount(String(Math.max(0, (Number(amount) || 0) - 1)))}><Minus size={15} /></Button><input aria-label="Hit point amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Amount" inputMode="numeric" /><Button aria-label="Increase hit point amount" onClick={() => setAmount(String((Number(amount) || 0) + 1))}><Plus size={15} /></Button></div><Button variant="danger" className="damage" disabled={!canChange} onClick={() => adjustHp(-1)}>Damage</Button><Button className="heal" disabled={!canChange} onClick={() => adjustHp(1)}>Heal</Button></div>
            </div>

            <div className="conditions-block"><span className="section-label">CONDITIONS</span><div className="chips">{selected.conditions.length === 0 && <span className="no-condition">No active conditions</span>}{selected.conditions.map((condition) => <Button className={`chip ${condition.toLowerCase()}`} disabled={!canChange} onClick={() => toggleCondition(condition)} key={condition}>{condition}<X size={13} /></Button>)}<Popover label="Add condition">{conditionOptions}</Popover></div></div>

            <div className="abilities">{selected.saves.map(([name, value]) => <div key={name}><span>{name}</span><strong>{value}</strong><small>{value >= 12 ? `+${Math.floor((value - 10) / 2)}` : Math.floor((value - 10) / 2)}</small></div>)}</div>

            {selected.details?.length > 0 && <div className="creature-details">{selected.details.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}
            <div className="actions"><div className="section-title"><span className="section-label">TRAITS, ACTIONS & REACTIONS</span><Sparkles size={16} /></div>{selected.actions.map((action) => {
              const key = `${selected.id}:${action.category}:${action.name}`
              const used = Boolean(usedAbilities[key])
              return <Button type="button" className={`action ${used ? 'used' : ''}`} aria-pressed={used} disabled={!canChange} onClick={() => toggleAbility(action)} key={`${action.category}:${action.name}`}><span className="action-name"><small>{action.category || 'Action'}</small><strong>{action.name}</strong></span><p>{action.text}</p><span className="action-toggle">{used ? <><RotateCcw size={13} /> Reset</> : <><Check size={13} /> Mark used</>}</span></Button>
            })}</div>
          </article>

          <section className="roster"><div className="roster-heading"><div><span className="eyebrow">AT A GLANCE</span><h2>Battlefield</h2></div><div className="legend"><span><i className="hero-dot" /> Allies</span><span><i className="enemy-dot" /> Enemies</span></div></div><div className="roster-grid">{combatants.filter((c) => c.id !== selectedId).slice(0, 4).map((item) => <Button key={item.id} onClick={() => setSelectedId(item.id)} className="roster-card"><span className={`avatar ${item.side} ${item.artwork ? 'has-artwork' : ''}`}>{item.hp === 0 ? <Skull size={16} /> : item.artwork ? <img src={item.artwork} alt="" /> : item.short}</span><span className="roster-data"><strong>{item.name}<small>AC {item.ac}</small></strong><HealthBar value={item.hp} max={item.maxHp} /><em>{item.hp} / {item.maxHp} HP</em></span></Button>)}</div></section>
          </>}
        </section>
      </div>
      {showAddCombatant && <Modal className="modal-backdrop" label="Add combatants" onClose={() => setShowAddCombatant(false)}>
        <form className="combatant-modal ledger-form" onSubmit={addCombatant} onMouseDown={(event) => event.stopPropagation()}>
          <div className="modal-heading"><span className="modal-icon"><Upload size={19} /></span><div><span className="eyebrow">IMPORT CREATURE</span><h2>Add a combatant</h2></div><Button type="button" className="close-button" disabled={!canChange} onClick={() => setShowAddCombatant(false)} aria-label="Close"><X size={19} /></Button></div>
          {multiplayer?.library&&<Button type="button" disabled={!canChange} onClick={()=>{setShowAddCombatant(false);setLibraryInitial(undefined);setCombatantLibraryOpen(true)}}>Choose from Combatant Library</Button>}
          <p className="modal-help">Paste a plain-text stat block. We’ll pull out its core stats, skills, senses, traits, actions, and reactions.</p>
          <label className="field-label" htmlFor="stat-block">STAT BLOCK</label>
          <textarea id="stat-block" value={statBlock} onChange={(event) => setStatBlock(event.target.value)} placeholder={exampleStatBlock} autoFocus />
          <div className="import-options">
            <label><span className="field-label">INITIATIVE <em>(AUTO IF BLANK)</em></span><input type="number" value={newInitiative} onChange={(event) => setNewInitiative(event.target.value)} placeholder="Auto" /></label>
            <label><span className="field-label">HOW MANY</span><input type="number" min="1" max="20" value={newQuantity} onChange={(event) => setNewQuantity(event.target.value)} /></label>
            <fieldset><legend className="field-label">ALLEGIANCE</legend><div className="side-picker"><Button type="button" aria-pressed={newSide==='hero'} className={newSide === 'hero' ? 'active hero-choice' : ''} onClick={() => setNewSide('hero')}>Ally</Button><Button type="button" aria-pressed={newSide==='enemy'} className={newSide === 'enemy' ? 'active enemy-choice' : ''} onClick={() => setNewSide('enemy')}>Enemy</Button><Button type="button" aria-pressed={newSide==='neutral'} className={newSide==='neutral'?'active neutral-choice':''} onClick={()=>setNewSide('neutral')}>Neutral</Button></div></fieldset>
          </div>
          <div className="modal-actions"><Button type="button" className="cancel-button" disabled={!canChange} onClick={() => setShowAddCombatant(false)}>Cancel</Button><Button type="submit" variant="primary" className="primary" disabled={!canChange || !statBlock.trim()}><Plus size={17} /> Add to encounter</Button></div>
        </form>
      </Modal>}
    </main>
  )
}

export default App
