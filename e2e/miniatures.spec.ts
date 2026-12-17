import {multiplayerMode,sessionAction,combatantAction,openSetup,closeSetup} from './shell-helpers'
import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { makeTexturedGlb } from '../test-fixtures/glb'
import { projectBattlefield,clickBattlefield } from './workspace-helpers'
test.use({actionTimeout:15000})
async function cameraState(page:Page){return page.locator('.battlefield-wrap canvas:visible').evaluate(async node=>{for(const resource of performance.getEntriesByType('resource').filter(r=>r.name.includes('/@react-three_fiber.js')).reverse()){const module=await import(resource.name),state=module._roots.get(node)?.store.getState();if(state?.controls)return{position:state.camera.position.toArray(),target:state.controls.target.toArray()}}throw new Error('No mounted camera')})}
async function api(page: Page, path: string, body?: unknown) {
  return page.evaluate(async ({path,body})=>{const{csrf}=await(await fetch('/api/session')).json();const r=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw new Error(await r.text());return r.json()},{path,body})
}
// Hold the first anonymous response until any Strict Mode duplicate has arrived.
// Node fetch has no browser cookie jar: only fulfilling a route applies Set-Cookie.
async function reorderInitialSession(page:Page){
  let count=0,release=()=>{},ready=()=>{}
  const released=new Promise<void>(resolve=>{release=resolve}),firstReady=new Promise<void>(resolve=>{ready=resolve})
  let firstRequest:import('@playwright/test').Request|undefined
  await page.route('**/api/session',async route=>{
    const number=++count
    if(number===1)firstRequest=route.request()
    const response=await fetch(route.request().url(),{headers:route.request().headers()})
    const body=await response.text(),cookie=response.headers.get('set-cookie')
    expect(response.status).toBe(200)
    if(number===1){ready();await released}
    await route.fulfill({status:response.status,headers:{'content-type':'application/json',...(cookie?{'set-cookie':cookie}:{})},body})
  })
  return {release,finish:async()=>{
    await firstReady
    // With the old duplicate, let its CSRF response initialise the form first.
    if(count>1)await expect(page.getByRole('button',{name:'Join campaign',exact:true})).toBeEnabled()
    const finished=page.waitForEvent('requestfinished',request=>request===firstRequest)
    release();await finished
  }}
}
async function floorClick(page: Page, x: number, z: number) {
  await clickBattlefield(page,{x:x-9.5,y:0,z:z-9.5})
}

test('DM assigns shared miniatures live; two players retain movement, fallback and independent cameras', async ({page,browser})=>{
  const frames:string[]=[],sockets:string[]=[];page.on('websocket',socket=>{sockets.push(socket.url());socket.on('framesent',event=>{if(String(event.payload).includes('game.command'))frames.push(String(event.payload))})})
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/');await multiplayerMode(page)
  await page.getByLabel('Email',{exact:true}).fill(randomUUID()+'@example.test');await page.getByLabel('Password (12+ characters)',{exact:true}).fill('Miniature Browser Password 2049!');await page.getByRole('button',{name:'Create account',exact:true}).click();await openSetup(page)
  await page.getByLabel('New campaign',{exact:true}).fill('Miniature campaign');await page.getByRole('button',{name:'Create campaign',exact:true}).click();await expect(page.getByLabel('New encounter',{exact:true})).toBeEnabled()
  const campaign=await page.getByRole('combobox',{name:'Campaign',exact:true}).inputValue(),path='/campaigns/'+campaign
  const asset=await page.evaluate(async bytes=>{const{csrf}=await(await fetch('/api/session')).json();const data=new FormData();data.set('metadata',JSON.stringify({name:'Shared skeleton',category:'monster'}));data.set('file',new Blob([new Uint8Array(bytes)]),'skeleton.glb');const r=await fetch('/api/assets',{method:'POST',headers:{'X-CSRF-Token':csrf},body:data});if(!r.ok)throw new Error(await r.text());return r.json()},Array.from(await makeTexturedGlb()))
  const file={version:1,round:1,combatants:[1,2].map(id=>({id,name:'Hero '+id,side:'hero',hp:10,maxHp:10,ac:15,initiative:20-id,conditions:[],saves:[],actions:[]})),battleMap:{width:20,height:20,tokens:{'1':{x:8,z:9},'2':{x:11,z:9}}}}
  await api(page,path+'/encounters',{name:'Miniature encounter',file});await sessionAction(page,'Start multiplayer session')
  const contexts=[await browser.newContext(),await browser.newContext()],players:Page[]=[],releaseBootstraps:(()=>void)[]=[];let modelRequests=0
  try{
    for(const[index,context]of contexts.entries()){
      const invitation=await api(page,path+'/invitations',{}),player=await context.newPage();players.push(player);player.on('pageerror',e=>errors.push(e.message))
      let sessionBootstraps=0;player.on('request',r=>{if(new URL(r.url()).pathname==='/api/session')sessionBootstraps++})
      const reordered=index===0?await reorderInitialSession(player):null
      if(reordered)releaseBootstraps.push(reordered.release)
      if(index===0)player.on('request',r=>{if(new URL(r.url()).pathname===`/api/assets/${asset.id}/file`)modelRequests++})
      else await player.route('**/api/assets/*/file?**',route=>route.fulfill({status:503,body:'Temporary storage failure'}))
      // Release the anonymous bootstrap before interacting with its dependent form.
      // Credential transitions deliberately refresh the session again later.
      await player.goto(invitation.url);await reordered?.finish();await player.getByLabel('Display name').fill('Player '+(index+1))
      expect(sessionBootstraps,'one anonymous session bootstrap per player').toBe(1)
      const redemption=player.waitForResponse(response=>new URL(response.url()).pathname==='/api/invitations/redeem'&&response.request().method()==='POST')
      await player.getByRole('button',{name:'Join campaign',exact:true}).click()
      const redeemed=await redemption
      expect(redeemed.status(),`invitation redemption: ${(await redeemed.json()).error?.code??'ok'}`).toBe(201)
      await expect(player.locator('.connection')).toHaveText('Connected')
      await expect(player.getByRole('button',{name:'Assign 3D Miniature',exact:true})).toHaveCount(0)
    }
    await openSetup(page);await page.getByRole('combobox',{name:/^Controlled by /}).nth(0).selectOption({label:'Player 1'});await page.getByRole('combobox',{name:/^Controlled by /}).nth(1).selectOption({label:'Player 2'})
    await closeSetup(page)
    for(const[id,scale,rotation,size]of[[1,'1.5','90','Large'],[2,'.75','180','Small']]as const){
      await page.locator('.initiative-item:visible').filter({hasText:'Hero '+id}).click()
      await combatantAction(page,'Assign 3D Miniature');const dialog=page.getByRole('dialog')
      await dialog.getByRole('button',{name:'Browse Asset Library',exact:true}).click();await dialog.getByLabel('Filter category',{exact:true}).selectOption('monster')
      await dialog.locator('.asset-card').filter({hasText:'Shared skeleton'}).click();await expect(dialog.getByRole('region',{name:'3D asset preview',exact:true}).locator('canvas')).toBeVisible()
      await dialog.getByRole('button',{name:'Use this model',exact:true}).click()
      await dialog.getByLabel('Miniature scale',{exact:true}).fill(scale);await dialog.getByLabel('Miniature rotation (degrees)',{exact:true}).fill(rotation);await dialog.getByLabel('Miniature base size',{exact:true}).selectOption(size)
      if(id===2)await dialog.getByLabel('Show miniature base',{exact:true}).uncheck()
      await dialog.getByRole('button',{name:'Save miniature',exact:true}).click();await expect(dialog).toHaveCount(0)
    }
    await expect(players[0].locator('[data-miniature-state=ready]')).toHaveCount(2);expect(modelRequests).toBe(1)
    // A hit on the GLB selects the existing combatant, rather than moving it.
    await players[0].locator('.map-initiative-list button').filter({hasText:'Hero 2'}).click()
    const otherHero=players[0].getByRole('toolbar',{name:'Hero 2 controls',exact:true})
    await expect(otherHero).toHaveClass(/grimoire-wheel/)
    await expect(otherHero.getByRole('button',{name:'Nudge X',exact:true})).toHaveCount(0)
    await expect(otherHero.getByRole('button',{name:'Delete',exact:true})).toHaveCount(0)
    await expect(otherHero.getByRole('button',{name:'Token-eye view',exact:true})).toHaveCount(0)
    // Dismiss the contextual surface before testing an adjacent mesh hit.
    await players[0].getByRole('button',{name:'Dismiss object controls',exact:true}).click()
    await clickBattlefield(players[0],{x:-1.5,y:.62,z:-.25})
    await expect(players[0].locator('.map-initiative-list button').filter({hasText:'Hero 1'})).toHaveAttribute('aria-pressed','true')
    await expect(players[0].getByRole('toolbar',{name:'Hero 1 controls',exact:true}).getByRole('button',{name:'Nudge X',exact:true})).toBeEnabled()
    await players[0].getByRole('toolbar',{name:'Hero 1 controls',exact:true}).getByRole('button',{name:'Token-eye view',exact:true}).click()
    await expect(players[0].getByTestId('token-eye-look-area')).toBeVisible()
    await expect(players[1].getByTestId('token-eye-look-area')).toHaveCount(0)
    await players[0].keyboard.press('Escape')
    await expect(players[0].getByTestId('token-eye-look-area')).toHaveCount(0)
    await expect(players[1].getByText('Model unavailable',{exact:true})).toHaveCount(2)
    await players[1].locator('.map-initiative-list button').filter({hasText:'Hero 2'}).click();await floorClick(players[1],10,14)
    await expect.poll(async()=>(await api(page,path+'/snapshot')).state.battleMap.tokens['2']).toEqual({x:10,z:14})
    await floorClick(players[0],14,14);await expect.poll(async()=>(await api(page,path+'/snapshot')).state.battleMap.tokens['1']).toEqual({x:14,z:14})
    const snapshot=await api(page,path+'/snapshot');expect(snapshot.state.combatants[0].miniature.rotation).toBe(90);expect(snapshot.state.combatants[1].miniature.scale).toBe(.75)
    await players[1].keyboard.press('Escape')
    await expect(players[1].getByRole('toolbar',{name:'Hero 2 controls',exact:true})).toHaveCount(0)
    await players[1].unroute('**/api/assets/*/file?**')
    for(let i=2;i>0;i--){await players[1].getByRole('button',{name:'Retry model',exact:true}).first().click({force:true});await expect(players[1].getByRole('button',{name:'Retry model',exact:true})).toHaveCount(i-1)}
    await expect(players[1].locator('[data-miniature-state=ready]')).toHaveCount(2)
    const otherView=await players[1].locator('canvas').screenshot(),canvas=players[0].locator('canvas'),box=(await canvas.boundingBox())!
    await players[0].mouse.move(box.x+box.width*.4,box.y+box.height*.4);await players[0].mouse.down();await players[0].mouse.move(box.x+box.width*.65,box.y+box.height*.5,{steps:15});await players[0].mouse.up();await players[0].waitForTimeout(1500)
    expect((await players[1].locator('canvas').screenshot()).equals(otherView)).toBe(true)
    await contexts[0].setOffline(true);await expect(players[0].locator('.connection')).toHaveText('Reconnecting');await contexts[0].setOffline(false);await expect(players[0].locator('.connection')).toHaveText('Connected');await expect(players[0].locator('[data-miniature-state=ready]')).toHaveCount(2);expect(modelRequests).toBe(1)
    await page.locator('.initiative-item:visible').filter({hasText:'Hero 2'}).click();await combatantAction(page,'Assign 3D Miniature');await page.getByRole('dialog').getByRole('button',{name:'Restore placeholder token',exact:true}).click();await expect(players[0].locator('[data-miniature-state=ready]')).toHaveCount(1)
    await page.getByRole('button',{name:'Battle map',exact:true}).click();await expect(page.locator('main:visible [data-miniature-state=ready]')).toHaveCount(1);await page.screenshot({path:'/tmp/playable-miniatures.png',fullPage:true})
    // Phase 1: presentation/draft changes must not mutate an encounter or reconnect.
    await projectBattlefield(page,{x:0,y:0,z:0});await page.locator('.map-initiative-list button').filter({hasText:'Hero 1'}).click()
    const before=await api(page,path+'/snapshot'),pose=await cameraState(page),mapCanvas=page.locator('.battlefield-wrap canvas:visible'),handle=await mapCanvas.elementHandle(),socketCount=sockets.length,frameCount=frames.length
    await combatantAction(page,'Assign 3D Miniature');const settings=page.getByRole('dialog',{name:'Miniature settings for Hero 1',exact:true})
    await expect(settings.getByText('3D model assigned',{exact:true})).toBeVisible();await settings.getByLabel('Miniature scale',{exact:true}).fill('2')
    await settings.getByRole('button',{name:'Browse Asset Library',exact:true}).click();await settings.getByRole('button',{name:'Cancel selection',exact:true}).click();await expect(settings.getByLabel('Miniature scale',{exact:true})).toHaveValue('2')
    await settings.getByRole('button',{name:'Close miniature settings',exact:true}).click()
    const after=await api(page,path+'/snapshot');expect(after.revision).toBe(before.revision);expect(after.state.combatants).toEqual(before.state.combatants);expect(await cameraState(page)).toEqual(pose);expect(await mapCanvas.evaluate((node,previous)=>node===previous,handle)).toBe(true);expect(sockets).toHaveLength(socketCount);expect(frames).toHaveLength(frameCount)
    const unknown=randomUUID();await api(page,path+'/encounters',{name:'Unknown miniature',file:{...file,combatants:[{...file.combatants[0],miniature:{assetId:unknown}}]}})
    await expect(players[0].getByText('Model unavailable',{exact:true})).toBeVisible();await expect(players[0].locator('canvas')).toBeVisible();expect(errors).toEqual([])
  }finally{for(const release of releaseBootstraps)release();for(const context of contexts)await context.close()}
})
