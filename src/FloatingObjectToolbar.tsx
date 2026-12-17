import {useState,type ReactNode,type RefObject} from 'react'
import {ArrowDownLeft, ArrowUpRight, Copy, DoorClosed, DoorOpen, Eye, Lock, Move, Palette, Pencil, RotateCw, Settings2, Trash2} from 'lucide-react'
type Axis = 'X'|'Y'|'Z'
export interface ObjectToolbarContext{title:string;position:[number,number,number];actions:{label:string;run:()=>void;disabled?:boolean}[];properties?:ReactNode;onDismiss:()=>void;radial?:boolean;axes?:Axis[];nudge?:(axis:Axis,direction:number)=>void;resize?:(direction:number)=>void;rename?:(label:string)=>void;disabled?:boolean}
const icons:Record<string,ReactNode>={Move:<Move/>,Rotate:<RotateCw/>,Scale:<ArrowUpRight/>,Duplicate:<Copy/>,Delete:<Trash2/>,Remove:<Trash2/>,Properties:<Settings2/>,Rename:<Pencil/>,Open:<DoorOpen/>,Close:<DoorClosed/>,Lock:<Lock/>,'Unlock / close':<DoorClosed/>,'Change appearance':<Palette/>,Appearance:<Palette/>,'Token-eye view':<Eye/>}
export default function FloatingObjectToolbar({context,target}:{context:ObjectToolbarContext;target:RefObject<HTMLDivElement|null>}){
 const [panel,setPanel]=useState<Axis|'Scale'|'Rename'|null>(null)
 const dismiss=()=>{const canvas=target.current?.closest('.tabletop-shell')?.querySelector<HTMLElement>('.battlefield-wrap');context.onDismiss();canvas?.setAttribute('tabindex','-1');canvas?.focus({preventScroll:true})}
 if(context.radial){
  const move=context.actions.find(action=>action.label==='Move'||action.label==='Move token')
  const entries=[
   ...(context.rename?[{label:'Rename',run:()=>setPanel('Rename')}]:[]),
   ...context.actions.filter(action=>action!==move&&!(action.label==='Scale'&&context.resize)),
   ...(context.resize?[{label:'Scale',run:()=>setPanel('Scale')}]:[]),
   ...(context.nudge?(context.axes??(['X','Y','Z'] as const)).map(axis=>({label:axis,run:()=>setPanel(axis)})):[]),
  ]
  return <div ref={target} className="floating-object-toolbar grimoire-wheel" role="toolbar" aria-label={`${context.title} controls`} onPointerDown={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();if(panel)setPanel(null);else dismiss()}}}>
    <div className="grimoire-wheel-ring">
      {entries.map((action,index)=>{
        const angle=index*2*Math.PI/entries.length-Math.PI/2
        return <button key={action.label} type="button" data-axis={action.label.length===1?action.label:undefined} disabled={context.disabled||('disabled' in action&&action.disabled)} style={{left:`${50+38*Math.cos(angle)}%`,top:`${50+38*Math.sin(angle)}%`}} aria-label={action.label.length===1?`Nudge ${action.label}`:action.label} title={action.label.length===1?`Nudge ${action.label}`:action.label} onClick={action.run}>{icons[action.label]??action.label}</button>
      })}
    </div>
    {move&&<button className="grimoire-wheel-centre" type="button" aria-label={move.label} title="Move on map" disabled={move.disabled} onClick={move.run}><Move/></button>}
    <div className="grimoire-wheel-caption"><strong>{context.title}</strong><button type="button" aria-label="Dismiss object controls" onClick={dismiss}>×</button></div>
    {panel&&<div className="grimoire-wheel-panel">
      {panel==='Rename'?<form onSubmit={event=>{event.preventDefault();const label=String(new FormData(event.currentTarget).get('label')??'').trim();if(label){context.rename?.(label);setPanel(null)}}}>
        <label>Name<input name="label" defaultValue={context.title} required maxLength={150}/></label><button disabled={context.disabled}>Save name</button>
      </form>:<><strong>{panel==='Scale'?'Scale':`Nudge ${panel}`}</strong>{[-1,1].map(direction=><button key={direction} type="button" aria-label={`${panel} ${direction<0?'decrease':'increase'}`} disabled={context.disabled} onClick={()=>panel==='Scale'?context.resize?.(direction):context.nudge?.(panel,direction)}>{direction<0?<ArrowDownLeft/>:<ArrowUpRight/>}</button>)}</>}
      <button type="button" onClick={()=>setPanel(null)}>Done</button>
    </div>}
  </div>
 }
 return <div ref={target} className="floating-object-toolbar" role="toolbar" aria-label={`${context.title} controls`} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();dismiss()}}}><strong>{context.title}</strong><div className="floating-actions">{context.actions.map(a=><button key={a.label} disabled={a.disabled} onClick={a.run}>{a.label}</button>)}<button aria-label="Dismiss object controls" onClick={dismiss}>×</button></div>{context.properties&&<details><summary>Properties</summary>{context.properties}</details>}</div>
}
