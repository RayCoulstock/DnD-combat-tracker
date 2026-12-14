import {test,expect,type Page} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {blankDungeon} from '../shared/dungeon'
import {multiplayerMode,openSetup} from './shell-helpers'
test.use({actionTimeout:15000})
async function api(page:Page,path:string,body?:unknown){return page.evaluate(async({path,body})=>{const{csrf}=await(await fetch('/api/session')).json();const r=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error('API '+r.status);return r.json()},{path,body})}
async function fixture(page:Page){await page.goto('/');await api(page,'/auth/register',{email:randomUUID()+'@example.test',password:'Campaign Membership Browser Password 2056!'});const a=await api(page,'/campaigns',{name:'Warehouse campaign'}),b=await api(page,'/campaigns',{name:'Cavern campaign'});await api(page,'/campaigns',{name:'Unrelated secret campaign'});for(const c of[a,b])await api(page,'/campaigns/'+c.id+'/encounters',{name:c.name,file:{version:1,round:1,combatants:[],dungeonMap:blankDungeon('map-'+c.id,c.name,8,8)}});await api(page,'/campaigns/'+a.id+'/session',{active:true});return{a,b}}
async function dashboard(page:Page){const button=page.getByRole('button',{name:'My Campaigns',exact:true});if(await button.isVisible())await button.click();else{await page.getByRole('button',{name:'Account',exact:true}).click();await page.getByRole('menuitem',{name:'My Campaigns',exact:true}).click()}await expect(page.getByRole('region',{name:'My Campaigns',exact:true})).toBeVisible()}
test('My Campaigns switches authorized memberships, distinguishes live/waiting, and fits phone/tablet layouts',async({page,browser})=>{
 const{a,b}=await fixture(page),context=await browser.newContext(),p=await context.newPage(),email=randomUUID()+'@example.test',password='Member Dashboard Browser Password 2056!'
 try{
  const ia=await api(page,'/campaigns/'+a.id+'/invitations',{});await p.goto(ia.url);await p.getByLabel('Email',{exact:true}).fill(email);await p.getByLabel('Password (12+ characters)',{exact:true}).fill(password);await p.getByLabel('Account nickname',{exact:true}).fill('Explorer');await p.getByRole('button',{name:'Create player account',exact:true}).click();await expect(p.locator('.connection')).toHaveText('Connected')
  const ib=await api(page,'/campaigns/'+b.id+'/invitations',{});await p.goto(ib.url);await p.getByRole('button',{name:'Accept invitation',exact:true}).click();await expect(p.getByText('Waiting for the DM to open and start an encounter.',{exact:true})).toBeVisible()
  await dashboard(p);const panel=p.getByRole('region',{name:'My Campaigns',exact:true});await expect(panel.getByRole('heading',{name:a.name,exact:true})).toBeVisible();await expect(panel.getByRole('heading',{name:b.name,exact:true})).toBeVisible();await expect(panel.getByText('Unrelated secret campaign',{exact:true})).toHaveCount(0)
  await panel.getByRole('button',{name:'Join '+a.name,exact:true}).click();await expect(p.locator('canvas:visible')).toHaveCount(1);await expect(p.getByRole('region',{name:'Dungeon map: '+a.name,exact:true})).toBeVisible()
  await dashboard(p);await panel.getByRole('button',{name:'Wait for '+b.name,exact:true}).click();await expect(p.locator('canvas:visible')).toHaveCount(0);await expect(p.getByText('Waiting for the DM to open and start an encounter.',{exact:true})).toBeVisible()
  await p.setViewportSize({width:390,height:844});await dashboard(p);expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await p.keyboard.press('Tab');await expect(p.locator(':focus')).toHaveCount(1);await p.screenshot({path:test.info().outputPath('my-campaigns-phone.png')})
  await p.setViewportSize({width:768,height:1000});expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await p.screenshot({path:test.info().outputPath('my-campaigns-tablet.png')})
 }finally{await context.close()}
})
test('DM can issue a targeted legacy claim and revoke access without signing the account out of other campaigns',async({page,browser})=>{
 const{a,b}=await fixture(page),context=await browser.newContext(),p=await context.newPage()
 try{
  const invite=await api(page,'/campaigns/'+a.id+'/invitations',{});await p.goto(invite.url);await p.getByLabel('Display name',{exact:true}).fill('Legacy explorer');await p.getByRole('button',{name:'Join campaign',exact:true}).click();await expect(p.locator('.connection')).toHaveText('Connected');const legacy=(await api(p,'/session')).actor.id
  await multiplayerMode(page);await page.getByRole('combobox',{name:'Campaign',exact:true}).selectOption(a.id);await openSetup(page);await page.getByRole('button',{name:'Issue claim invitation for Legacy explorer',exact:true}).click();await expect.poll(async()=>(await page.getByLabel('Invitation link',{exact:true}).inputValue()).includes('#invite=')).toBe(true);const link=await page.getByLabel('Invitation link',{exact:true}).inputValue()
  const email=randomUUID()+'@example.test'
  await p.goto(link);await p.getByLabel('Email',{exact:true}).fill(email);await p.getByLabel('Password (12+ characters)',{exact:true}).fill('Targeted Claim Browser Password 2056!');await p.getByLabel('Account nickname',{exact:true}).fill('Explorer account');await p.getByRole('button',{name:'Create player account',exact:true}).click();await expect(p.locator('.connection')).toHaveText('Connected');expect((await api(p,'/session')).actor.id).toBe(legacy)
  await page.getByRole('button',{name:'Generate password reset link for Legacy explorer',exact:true}).click()
  const reset=page.getByRole('dialog',{name:'Player password reset link',exact:true})
  const resetURL=await reset.getByLabel('Password reset link',{exact:true}).inputValue()
  await reset.getByRole('button',{name:'Done',exact:true}).click()
  await p.goto(resetURL)
  const newPassword='Targeted Recovery Browser Password 2056!'
  await p.getByLabel('New password (12+ characters)',{exact:true}).fill(newPassword)
  await p.getByLabel('Confirm new password',{exact:true}).fill(newPassword)
  await p.getByRole('button',{name:'Set new password',exact:true}).click()
  await expect(p.getByText('Password changed. Sign in with your new password.')).toBeVisible()
  await p.getByRole('button',{name:'Continue to sign in',exact:true}).click()
  await p.getByLabel('Email',{exact:true}).fill(email)
  await p.getByLabel('Password (12+ characters)',{exact:true}).fill(newPassword)
  await p.getByRole('button',{name:'Sign in',exact:true}).click()
  await expect.poll(async()=>(await api(p,'/session')).actor?.id).toBe(legacy)
  const other=await api(page,'/campaigns/'+b.id+'/invitations',{});await p.goto(other.url);await p.getByRole('button',{name:'Accept invitation',exact:true}).click();await expect(p.getByText('Waiting for the DM to open and start an encounter.',{exact:true})).toBeVisible()
  const remove=page.getByRole('button',{name:'Remove Legacy explorer from campaign',exact:true})
  page.once('dialog',d=>d.dismiss());await remove.click();expect((await api(page,'/campaigns/'+a.id)).members[0].status).toBe('active')
  page.once('dialog',d=>d.accept());await remove.click();await expect.poll(async()=>(await api(page,'/campaigns/'+a.id)).members[0].status).toBe('revoked');await expect(remove).toHaveCount(0);await expect(page.getByText('Removed players (1)',{exact:true})).toBeVisible();expect((await api(p,'/session')).account).not.toBeNull();await dashboard(p);await expect(p.getByRole('region',{name:'My Campaigns',exact:true}).getByRole('heading',{name:a.name,exact:true})).toHaveCount(0);await expect(p.getByRole('heading',{name:b.name,exact:true})).toBeVisible()
 }finally{await context.close()}
})
