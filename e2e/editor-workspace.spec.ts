import {sessionAction} from './shell-helpers'
import {test,expect} from '@playwright/test'
test('bounded editor preserves canvas, accessible tools, inspector and camera controls',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Map editor',exact:true}).click()
 const workspace=page.locator('.dungeon-builder:visible'),inspector=workspace.getByRole('complementary',{name:'Map inspector'}),canvas=workspace.locator('canvas');await expect(canvas).toBeVisible();const original=await canvas.elementHandle()
 await expect(workspace.getByRole('button',{name:'Expand roster',exact:true})).toBeVisible();await workspace.getByRole('button',{name:'Expand roster',exact:true}).click();await expect(workspace.getByRole('button',{name:'Collapse roster',exact:true})).toBeVisible();await workspace.getByRole('button',{name:'Collapse roster',exact:true}).click()
 await inspector.locator('summary').filter({hasText:'New blank map'}).click();await inspector.getByLabel('Map name',{exact:true}).fill('Workspace test');await inspector.getByRole('button',{name:'Create blank map',exact:true}).click();await expect(workspace.getByRole('region',{name:'Dungeon map: Workspace test',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Encounter Ledger — Table',exact:true}).click();await workspace.getByRole('button',{name:'Wall tools',exact:true}).click();await page.getByRole('menuitem',{name:'Draw wall',exact:true}).click();await expect(workspace.getByRole('button',{name:'Wall tools',exact:true})).toHaveAttribute('aria-pressed','true');await expect(inspector.getByRole('group',{name:'Wall material',exact:true})).toBeVisible()
 await workspace.getByRole('button',{name:'Hide panel »',exact:true}).click();await expect(inspector).toBeHidden();await workspace.getByRole('button',{name:'Show inspector «',exact:true}).click();await expect(inspector).toBeVisible();expect(await original!.evaluate(node=>node===document.querySelector('.dungeon-builder canvas'))).toBe(true)
 await inspector.getByLabel('Map name',{exact:true}).fill('vfwd');await expect(workspace.getByRole('button',{name:'Wall tools',exact:true})).toHaveAttribute('aria-pressed','true')
 await inspector.getByRole('button',{name:'Collapse all',exact:true}).click();await expect(inspector.locator('details[open]')).toHaveCount(0)
 await workspace.getByRole('button',{name:'Reset camera',exact:true}).click();await workspace.getByRole('button',{name:'Top-down',exact:true}).click();await workspace.getByRole('button',{name:'Zoom in',exact:true}).click();await workspace.getByRole('button',{name:'Reset camera',exact:true}).click()
 const download=page.waitForEvent('download');await sessionAction(page,'Export encounter');const stream=await(await download).createReadStream(),chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));const saved=JSON.parse(Buffer.concat(chunks).toString());expect(saved.dungeonMap.walls).toEqual([]);expect(saved.dungeonMap.floors).toEqual([]);
 const box=(await workspace.boundingBox())!;expect(box.y+box.height).toBeLessThanOrEqual(1000);expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await page.screenshot({path:'/tmp/editor-workspace.png',fullPage:true});await page.setViewportSize({width:390,height:844});await expect(workspace.getByRole('button',{name:'Hide panel »',exact:true})).toBeVisible();await workspace.getByRole('button',{name:'Hide panel »',exact:true}).click();await expect(canvas).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([])
})

test('editor chrome uses Grimoire colours and the tool rail fits without scrolling', async ({page}) => {
 await page.goto('/')
 await page.getByRole('button',{name:'Map editor',exact:true}).click()
 const workspace=page.locator('.dungeon-builder:visible')
 const colour='rgb(23, 20, 43)'
 await expect(page.getByRole('banner',{name:'Application bar'})).toHaveCSS('background-color',colour)
 await expect(page.getByRole('region',{name:'Session bar'})).toHaveCSS('background-color',colour)
 await expect(workspace.locator('.workspace-inspector')).toHaveCSS('background-color',colour)
 for(const slot of [1,2,3,4,5,6]){
  await expect(workspace.locator(`.dock-${slot}`)).toHaveCSS('background-color',colour)
 }
 const rail=workspace.locator('.dock-4')
 for(const [width,height] of [[1440,900],[1280,720],[390,640],[900,450]]){
  await page.setViewportSize({width,height})
  await expect.poll(()=>rail.evaluate(element=>{
   const bounds=element.getBoundingClientRect()
   return element.scrollHeight<=element.clientHeight+1 && element.scrollWidth<=element.clientWidth+1 &&
     [...element.querySelectorAll('button')].every(button=>{
      const rect=button.getBoundingClientRect()
      return rect.width>0 && rect.height>0 && rect.top>=bounds.top && rect.bottom<=bounds.bottom &&
        rect.left>=bounds.left && rect.right<=bounds.right
     })
  })).toBe(true)
 }
 await page.setViewportSize({width:1440,height:900})
 await rail.getByRole('button',{name:'Wall tools',exact:true}).click()
 await expect(page.getByRole('menu',{name:'Wall tools'})).toHaveCSS('background-color','rgb(33, 27, 56)')
})
