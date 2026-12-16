import {test,expect,type Page} from '@playwright/test'
import {blankDungeon} from '../shared/dungeon'
import {pointLightSchema,lightingTemplates} from '../shared/lighting'
import {sessionAction} from './shell-helpers'
import {battlefieldView} from './workspace-helpers'
async function resources(page:Page){return page.locator('canvas:visible').evaluate(async node=>{for(const url of [...new Set(performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/@react-three_fiber.js')))].reverse()){const m=await import(/* @vite-ignore */url),s=m._roots.get(node)?.store.getState();if(!s?.internal.active)continue;let points=0,shadows=0,shadowMaps=0;s.scene.traverse((o:{isPointLight?:boolean;castShadow:boolean;shadow?:{map?:unknown}})=>{if(o.isPointLight){points++;if(o.castShadow)shadows++;if(o.shadow?.map)shadowMaps++}});return{points,shadows,shadowMaps,textures:s.gl.info.memory.textures,scene:s.scene.uuid,renderer:s.gl.uuid}}return null})}
test('local quality bounds emitters and shadow resources across repeated switches without rebuilding the scene',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');const chooser=page.waitForEvent('filechooser');await sessionAction(page,'Import encounter');await(await chooser).setFiles({name:'quality.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,round:1,combatants:[],dungeonMap:{...blankDungeon('quality','Quality'),lighting:{environment:lightingTemplates.Daylight,sources:Array.from({length:10},(_,i)=>pointLightSchema.parse({id:'light'+i,name:'Light '+i,floorId:'ground',position:{x:2+i,z:5,heightFeet:5},castShadow:true}))}}}))});await page.getByRole('button',{name:'Battle map',exact:true}).click();await expect.poll(()=>resources(page)).toMatchObject({points:8,shadows:1});const original=await battlefieldView(page)
 const quality=async(name:string)=>{
  await page.getByRole('button',{name:'Rendering quality',exact:true}).click()
  await page.getByRole('menuitem',{name:name+' quality',exact:true}).click()
 }
 // React updates the light counts before the renderer allocates their shadow maps.
 const high={points:10,shadows:2,shadowMaps:2}
 await quality('High')
 await expect.poll(()=>resources(page)).toMatchObject(high)
 const baseline=(await resources(page))!
 for(let i=0;i<3;i++){
  await quality('Low')
  await expect.poll(()=>resources(page)).toMatchObject({points:4,shadows:0,shadowMaps:0})
  await expect.poll(async()=>(await resources(page))!.textures).toBeLessThanOrEqual(baseline.textures-2)
  await quality('High')
  await expect.poll(()=>resources(page)).toMatchObject(high)
  await expect.poll(async()=>(await resources(page))!.textures).toBeLessThanOrEqual(baseline.textures)
 }
 expect((await resources(page))!.scene).toBe(baseline.scene)
 expect(await battlefieldView(page)).toEqual(original)
})
