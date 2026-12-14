import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Copy,Upload,Plus,Save,Square,Link as LinkIcon,Check} from 'lucide-react'
import type {GameCommand,Member,Snapshot} from '../shared/domain'
import Modal from './Modal'
import './dm-setup.css'
export interface Campaign {id:string;name:string;hostName?:string;session_active?:boolean;role?:'dm'|'player';membershipStatus?:'host'|'active'}
export interface CampaignMember extends Member {status?:'active'|'revoked';joinedAt?:string}
export interface CampaignDetails extends Campaign {
  sessionActive:boolean;activeEncounterId:string|null;encounters:{id:string;name:string}[];members:CampaignMember[]
  invitations:{id:string;expires_at:string;redeemed_at:string|null;revoked_at:string|null;membershipId?:string|null}[]
}
interface Props {
  campaigns:Campaign[];campaignId:string;details:CampaignDetails|null;members:Member[];snapshot:Snapshot|null;online:boolean;busy:boolean;inviteURL:string
  checkpoints:{id:string;revision:number;created_at:string}[]
  chooseCampaign:(id:string)=>void;api:(path:string,body?:unknown)=>Promise<unknown>;run:(fn:()=>Promise<unknown>)=>Promise<void>;send:(command:GameCommand)=>Promise<void>
  setInviteURL:(url:string)=>void; section?:string; open?:boolean
}
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()||'?'
function PermissionSwitch({checked,disabled,label,onChange,onText,offText,title}:{checked:boolean;disabled:boolean;label:string;onChange:(value:boolean)=>Promise<void>;onText:string;offText:string;title?:string}){
  const[pending,setPending]=useState<boolean|null>(null),value=pending??checked
  return <label className="dm-switch" title={title}><input type="checkbox" role="switch" aria-label={label} aria-busy={pending!==null} checked={value} disabled={disabled||pending!==null} onChange={e=>{const next=e.target.checked;setPending(next);void onChange(next).finally(()=>setPending(null))}}/><span className="dm-switch-track" aria-hidden="true"/>{value?onText:offText}</label>
}
export default function DMSetupPanel({campaignId,details,members,snapshot,online,busy,inviteURL,checkpoints,chooseCampaign,api,run,send,setInviteURL,section,open}:Props){
  const[filter,setFilter]=useState<'all'|'hero'|'enemy'|'neutral'>('all'),[creation,setCreation]=useState<'blank'|'import'>('blank')
  const root=useRef<HTMLElement>(null)
  useEffect(()=>{if(open&&section)requestAnimationFrame(()=>root.current?.querySelector<HTMLElement>(`[data-setup-section="${section}"]`)?.scrollIntoView({block:'start'}))},[open,section])
  const[file,setFile]=useState<File|null>(null),[fileError,setFileError]=useState(''),[copied,setCopied]=useState(false),[dragging,setDragging]=useState(false)
  const[now,setNow]=useState(()=>Date.now())
  const[resetLink,setResetLink]=useState<{name:string;url:string}|null>(null)
  const[resetCopied,setResetCopied]=useState(false)
  useEffect(()=>{const next=details?.invitations.filter(i=>!i.revoked_at&&!i.redeemed_at).map(i=>new Date(i.expires_at).getTime()).filter(t=>t>now).sort((a,b)=>a-b)[0];if(!next)return;const timer=setTimeout(()=>setNow(Date.now()),Math.max(0,next-Date.now())+10);return()=>clearTimeout(timer)},[details,now])
  const fileInput=useRef<HTMLInputElement>(null),linkInput=useRef<HTMLInputElement>(null)
  const prefix=`/campaigns/${campaignId}`,combatants=snapshot?.state.combatants??[],party=combatants.filter(c=>c.side==='hero'),enemies=combatants.filter(c=>c.side==='enemy')
  const invitationPending=(i:CampaignDetails['invitations'][number])=>!i.revoked_at&&!i.redeemed_at&&new Date(i.expires_at).getTime()>now
  const managedMembers:CampaignMember[]=[...(details?.members??[]).map(member=>({
    ...member,accountLinked:members.find(live=>live.id===member.id)?.accountLinked??member.accountLinked,
  })),...members.filter(m=>!details?.members.some(known=>known.id===m.id))]
  const activeMembers=managedMembers.filter(member=>member.status!=='revoked')
  const removedMembers=managedMembers.filter(member=>member.status==='revoked')
  const pending=details?.invitations.filter(invitationPending)??[],past=details?.invitations.filter(i=>!invitationPending(i))??[]
  const selectFile=(candidate:File|undefined)=>{
    setFileError('')
    if(!candidate){setFile(null);return}
    if(!candidate.name.toLowerCase().endsWith('.json')||!candidate.size||candidate.size>12*1024*1024){setFile(null);if(fileInput.current)fileInput.current.value='';setFileError('Choose a non-empty .json encounter file up to 12 MB.');return}
    setFile(candidate);setCreation('import')
  }
  const createEncounter=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();const name=String(new FormData(e.currentTarget).get('name'))
    if(creation==='import'&&!file){setFileError('Choose an encounter JSON file first.');return}
    void run(async()=>{await api(prefix+'/encounters',{name,...(creation==='import'&&file?{file:JSON.parse(await file.text())}:{})});setFile(null);if(fileInput.current)fileInput.current.value=''})
  }
  const changeMode=(mode:'blank'|'import')=>{setCreation(mode);setFileError('');if(mode==='blank'){setFile(null);if(fileInput.current)fileInput.current.value=''}}
  const copyLink=async()=>{try{await navigator.clipboard.writeText(inviteURL);setCopied(true)}catch{linkInput.current?.select();setFileError('Clipboard unavailable. Select and copy the invitation link.')}}
  return <section ref={root} className="dm-setup" aria-label="Dungeon Master session setup">
    <div id="dm-setup-content">
      <div className="dm-setup-cards">
        <section className="dm-card" data-setup-section="campaign" aria-labelledby="campaign-card-title"><span className="dm-step">STEP 1<span>1</span></span><h2 id="campaign-card-title">Campaign</h2>
          <p className="dm-summary"><span><strong>{details?.encounters.length??0}</strong> encounters</span><span><strong>{members.length}</strong> players</span><span><strong>{members.filter(m=>m.connected).length}</strong> online</span></p>
          <div className="dm-divider"/>
          <form className="dm-compact-form" key={campaignId} onSubmit={e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get('name'));void run(()=>api(prefix+'/settings',{name}))}}><label className="dm-field">Rename campaign<input aria-label="Campaign name" name="name" defaultValue={details?.name??''} required maxLength={150} disabled={!details||busy}/></label><button disabled={!details||busy} aria-label="Rename campaign">Rename</button></form>
          <form className="dm-compact-form" onSubmit={e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get('name'));e.currentTarget.reset();void run(async()=>{const c=await api('/campaigns',{name}) as Campaign;chooseCampaign(c.id)})}}><label className="dm-field">Start a new campaign<input aria-label="New campaign" name="name" placeholder="e.g. Curse of the Sunken Crown" required maxLength={150}/></label><button disabled={busy} aria-label="Create campaign"><Plus size={15}/>Create</button></form>
        </section>
        <section className="dm-card" data-setup-section="encounter" aria-labelledby="encounter-card-title"><span className="dm-step">STEP 2<span>2</span></span><h2 id="encounter-card-title">Encounter</h2>
          <div className={`dm-session-strip ${details?.sessionActive?'live':''}`}><div><strong>{details?.sessionActive?`● Session live · Round ${snapshot?.state.round??1}`:'Session not started'}</strong><small>{snapshot?`Changes save automatically · ${combatants.length} combatants`:'Create or open an encounter to begin'}</small></div><div className="dm-actions"><button disabled={busy||!details?.activeEncounterId} aria-label="Save session" onClick={()=>void run(()=>api(prefix+'/checkpoints',{}))}><Save size={15}/>Save</button><button disabled={busy||!details?.activeEncounterId} aria-label={details?.sessionActive?'End session':'Start multiplayer session'} onClick={()=>void run(()=>api(prefix+'/session',{active:!details?.sessionActive}))}>{details?.sessionActive?<Square size={12}/>:null}{details?.sessionActive?'End session':'Start session'}</button></div></div>
          <div className="dm-divider"/><span className="dm-subheading">Add an encounter</span>
          <div className="dm-segmented" role="group" aria-label="Encounter source"><button aria-pressed={creation==='blank'} onClick={()=>changeMode('blank')}>Blank</button><button aria-pressed={creation==='import'} onClick={()=>changeMode('import')}>Import JSON</button></div>
          <form onSubmit={createEncounter}><div className="dm-compact-form"><label className="dm-field"><span className="visually-hidden">New encounter</span><input aria-label="New encounter" name="name" placeholder="Encounter name" required maxLength={150} disabled={!details||busy}/></label><button className="dm-primary" disabled={!details||busy} aria-label="Create / import encounter"><Plus size={16}/>Create encounter</button></div>
            <div className={`dm-dropzone ${dragging?'dragging':''}`} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(details&&!busy)selectFile(e.dataTransfer.files[0])}}>
              <Upload size={22} aria-hidden="true"/><div><strong>{file?file.name:'Drop encounter JSON here'}</strong><small>or <button type="button" className="dm-text-button" disabled={!details||busy} onClick={()=>fileInput.current?.click()}>browse files</button> · {creation==='blank'?'optional; selecting a file switches to Import JSON':'prefills combatants & map'}</small></div>
              <input ref={fileInput} className="visually-hidden" tabIndex={-1} aria-label="Optional encounter JSON" name="file" type="file" accept=".json,application/json" disabled={!details||busy} onChange={e=>selectFile(e.target.files?.[0])}/>
              {file&&<button type="button" className="dm-text-button" onClick={()=>{setFile(null);if(fileInput.current)fileInput.current.value=''}}>Remove file</button>}
            </div>
          </form>
        </section>
        <section className="dm-card" data-setup-section="players" aria-labelledby="players-card-title"><span className="dm-step">STEP 3<span>3</span></span><h2 id="players-card-title">Players</h2><label className="dm-field" htmlFor="dm-invite-link">Invite link</label>
          <div className="dm-invite"><LinkIcon size={16}/><input id="dm-invite-link" ref={linkInput} aria-label="Invitation link" readOnly value={inviteURL} placeholder="Generate a one-time invitation" onFocus={e=>e.target.select()}/><button disabled={!inviteURL} onClick={()=>void copyLink()}>{copied?<Check size={14}/>:<Copy size={14}/>} {copied?'Copied':'Copy'}</button><button className="dm-primary" disabled={!details||busy} aria-label="Invite player" onClick={()=>void run(async()=>{const data=await api(prefix+'/invitations',{}) as {url:string};setInviteURL(data.url);setCopied(false)})}>Invite</button></div>
          <p className="dm-hint">One use per link · expires after 30 minutes.</p><span className="dm-subheading">At the table</span><button className="dm-quiet" disabled={busy} onClick={()=>void run(async()=>{})}>Refresh members</button>
          <ul className="dm-player-list" aria-label="Campaign players">{activeMembers.map((member,index)=>{
            const assigned=combatants.filter(combatant=>combatant.ownerId===member.id)
            const connected=members.find(player=>player.id===member.id)?.connected
            const joined=member.joinedAt?new Date(member.joinedAt).toLocaleString():null
            return <li key={member.id}>
              <span className={`dm-player-avatar tone-${index%4}`} aria-hidden="true">{initials(member.displayName)}</span>
              <div className="dm-player-name">
                <strong>{member.displayName}</strong>
                <small>{assigned.length?`Plays ${assigned.map(combatant=>combatant.name).join(', ')}`:'No token assigned'}</small>
                <small>{member.accountLinked===undefined?'Active member':member.accountLinked?'Account linked':'Legacy browser'}{joined && ` · Joined ${joined}`}</small>
              </div>
              <span className={`dm-pill ${connected?'online':'offline'}`}>{connected?'● Online':'Offline'}</span>
              {member.accountLinked===false && <button className="dm-quiet" disabled={busy} aria-label={`Issue claim invitation for ${member.displayName}`} onClick={()=>void run(async()=>{
                const result=await api(prefix+'/invitations',{membershipId:member.id}) as {url:string}
                setInviteURL(result.url)
                setCopied(false)
              })}>Claim link</button>}
              {member.accountLinked && <button className="dm-quiet" disabled={busy} aria-label={`Generate password reset link for ${member.displayName}`} onClick={()=>void run(async()=>{
                const {url}=await api(prefix+`/members/${member.id}/password-reset`,{}) as {url:string}
                setResetCopied(false)
                setResetLink({name:member.displayName,url})
              })}>Reset link</button>}
              <button className="dm-quiet" aria-label={`Remove ${member.displayName} from campaign`} disabled={busy} onClick={()=>{
                if(confirm(`Remove ${member.displayName}${joined?` (joined ${joined})`:''} from this campaign? Their account stays active and you can reassign any tokens they controlled.`)) {
                  void run(()=>api(prefix+`/members/${member.id}/revoke`,{}))
                }
              }}>Remove</button>
            </li>
          })}
            {pending.map((i,index)=><li key={i.id}><span className="dm-player-avatar pending" aria-hidden="true">?</span><div className="dm-player-name"><strong>{i.membershipId?'Legacy claim invitation':'Awaiting player'}{pending.length>1?` ${index+1}`:''}</strong><small>Expires {new Date(i.expires_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</small></div><span className="dm-pill pending">Pending</span><button className="dm-quiet" disabled={busy} aria-label="Revoke invitation" onClick={()=>void run(()=>api(prefix+`/invitations/${i.id}/revoke`,{}))}>Revoke</button></li>)}
            {!activeMembers.length&&!pending.length&&<li className="dm-empty">Invite your players to join the table.</li>}
          </ul>
          {removedMembers.length>0&&<div className="dm-collapsibles"><details><summary>Removed players ({removedMembers.length})</summary>{removedMembers.map(member=><p key={member.id}>{member.displayName}{member.joinedAt&&` · Joined ${new Date(member.joinedAt).toLocaleString()}`}</p>)}</details></div>}
          {resetLink&&<Modal label="Player password reset link" onClose={()=>setResetLink(null)}>
            <p>Share this link privately with {resetLink.name}. It expires after 30 minutes and can be used once.</p>
            <label>Password reset link<input readOnly value={resetLink.url} onFocus={event=>event.target.select()} /></label>
            <button type="button" onClick={()=>void navigator.clipboard.writeText(resetLink.url).then(()=>setResetCopied(true)).catch(()=>setResetCopied(false))}>{resetCopied?'Copied':'Copy link'}</button>
            <button type="button" onClick={()=>setResetLink(null)}>Done</button>
          </Modal>}
          <div className="dm-collapsibles"><details data-setup-section="saves" open={section==='saves'?true:undefined}><summary>Saved sessions ({checkpoints.length})</summary>{checkpoints.map(c=><div className="dm-history-row" key={c.id}><span>Revision {c.revision}<small>{new Date(c.created_at).toLocaleString()}</small></span><button disabled={busy} onClick={()=>{if(confirm('Restore this saved session? Current state will be replaced.'))void run(()=>api(prefix+`/checkpoints/${c.id}/restore`,{}))}}>Restore save</button></div>)}{!checkpoints.length&&<p>No saved sessions yet.</p>}</details><details><summary>Past invitations ({past.length})</summary>{past.map(i=><p key={i.id}>{i.revoked_at?'Revoked':i.redeemed_at?'Redeemed':'Expired'} · {new Date(i.expires_at).toLocaleString()}</p>)}{!past.length&&<p>No past invitations.</p>}</details></div>
        </section>
      </div>
      <section data-setup-section="tokens" className="dm-card dm-tokens" aria-labelledby="tokens-title"><header className="dm-token-header"><div><span className="dm-eyebrow">STEP 4{snapshot?` · ${snapshot.name}`:''}</span><h2 id="tokens-title">Tokens & visibility</h2></div><div className="dm-segmented" role="group" aria-label="Filter tokens">{(['all','hero','enemy','neutral']as const).map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f==='all'?`All (${combatants.length})`:f==='hero'?`Party (${party.length})`:f==='enemy'?`Enemies (${enemies.length})`:`Neutral (${combatants.filter(c=>c.side==='neutral').length})`}</button>)}</div></header>
        <div className="dm-table-scroll"><table><thead><tr><th scope="col">Token</th><th scope="col">Side</th><th scope="col">Controlled by</th><th scope="col">Visible to players</th><th scope="col">HP shown</th><th scope="col">Health</th><th scope="col"><span className="visually-hidden">Combatant settings</span></th></tr></thead><tbody>{combatants.filter(c=>filter==='all'||c.side===filter).map(c=><tr key={c.id}><th scope="row"><div className="dm-token-name"><span className={`dm-token-avatar ${c.side}`} aria-hidden="true">{c.short==='?'?initials(c.name):c.short}</span><div><strong>{c.name}</strong><small>{c.role?`${c.role} · `:''}AC {c.ac}</small></div></div></th><td><span className={`dm-side ${c.side}`}>{c.side==='hero'?'Ally':c.side==='enemy'?'Enemy':'Neutral'}</span></td><td><select aria-label={`Controlled by ${c.name}`} disabled={!online||busy} value={c.ownerId??''} onChange={e=>void run(()=>send({type:'token.assign',combatantId:c.id,playerId:e.target.value||null}))}><option value="">Unassigned — DM controls</option>{details?.members.filter(m=>m.status==='revoked'&&m.id===c.ownerId).map(m=><option key={m.id} value={m.id} disabled>{m.displayName} (revoked)</option>)}{members.map(m=><option key={m.id} value={m.id}>{m.displayName}</option>)}</select></td>
          <td><PermissionSwitch checked={c.visible} disabled={!online||busy} label={`Visible to players: ${c.name}`} onText="Visible" offText="Hidden" onChange={visible=>run(()=>send({type:'combatant.visibility',combatantId:c.id,visible}))}/></td>
          <td><PermissionSwitch checked={c.hpShown===true} disabled={!online||busy} label={`Show HP to players: ${c.name}`} onText="Exact" offText="Private" title="Share exact HP with other players. The owner always sees their own HP." onChange={shown=>run(()=>send({type:'combatant.hp.visibility',combatantId:c.id,shown}))}/></td>
          <td><div className="dm-health"><span>{c.hp} / {c.maxHp}</span><progress aria-label={`Health: ${c.name}`} className={c.side} value={c.hp} max={c.maxHp}/></div></td>
          <td><details className="dm-combatant-edit"><summary aria-label={`Edit ${c.name}`}>···</summary><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(()=>send({type:'combatant.edit',combatantId:c.id,combatant:{...c,name:String(f.get('name')),initiative:Number(f.get('initiative')),maxHp:Number(f.get('maxHp')),hp:Math.min(c.hp,Number(f.get('maxHp'))),privateNotes:String(f.get('privateNotes'))}}))}}><label>Name<input name="name" defaultValue={c.name} required maxLength={200}/></label><label>Initiative<input name="initiative" type="number" defaultValue={c.initiative} min={-1000} max={1000} required/></label><label>Max HP<input name="maxHp" type="number" min={1} max={100000} defaultValue={c.maxHp} required/></label><label>DM notes<textarea name="privateNotes" defaultValue={c.privateNotes} maxLength={10000}/></label><button disabled={!online||busy}>Update combatant</button></form></details></td>
        </tr>)}</tbody></table></div>{!combatants.length&&<p className="dm-table-empty">Combatants will appear here when you create or import an encounter. Add combatants in the tracker below.</p>}{combatants.length>0&&!combatants.some(c=>filter==='all'||c.side===filter)&&<p className="dm-table-empty">No tokens in this group.</p>}
        {combatants.length>0&&<p className="dm-table-hint">HP shown shares exact hit points with other players. Owners always see their own character’s HP.</p>}
        {snapshot&&!snapshot.state.dungeonMap&&<details className="dm-map-settings"><summary>Battlefield dimensions</summary><form className="dm-compact-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(()=>send({type:'map.settings',showGrid:snapshot.state.battleMap.showGrid,showLabels:snapshot.state.battleMap.showLabels,width:Number(f.get('width')),height:Number(f.get('height'))}))}}><label>Map width<input name="width" type="number" min={1} max={100} defaultValue={snapshot.state.battleMap.width} required/></label><label>Map height<input name="height" type="number" min={1} max={100} defaultValue={snapshot.state.battleMap.height} required/></label><button disabled={!online||busy}>Resize map</button></form></details>}
      </section>
      {fileError&&<p className="dm-feedback" role="alert">{fileError}</p>}

    </div>
  </section>
}
