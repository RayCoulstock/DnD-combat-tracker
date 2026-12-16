import {sessionAction} from './shell-helpers'
import { test, expect } from '@playwright/test'
import { projectBattlefield } from './workspace-helpers'

test('placed chairs and tables can be selected and rotated', async ({ page }) => {
  await page.goto('/')
  const file = { version: 1, round: 1, combatants: [], dungeonMap: {
    schemaVersion: 1, id: 'selection', name: 'Furniture selection', width: 20, height: 20, theme: 'stone-dungeon', floors: [], walls: [], doors: [], props: [
      { id: 'chair', type: 'chair', position: { x: 8, z: 10 }, rotation: 0 },
      { id: 'table', type: 'table', position: { x: 12, z: 10 }, rotation: 0 },
    ],
  } }
  await page.locator('input[type=file]').first().setInputFiles({ name: 'furniture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
  await page.getByRole('button', { name: 'Map editor', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Dungeon map: Furniture selection', exact: true })).toBeVisible()
  const canvas = page.locator('canvas:visible')
  const tools = page.locator('.builder-tools:visible')
  const initial = await projectBattlefield(page, {x:0,y:0,z:0})
  await page.keyboard.press('w')
  await expect.poll(async()=>(await projectBattlefield(page,{x:0,y:0,z:0})).y).not.toBeCloseTo(initial.y,0)
  await page.keyboard.press('s')
  for (const prop of file.dungeonMap.props) {
    // Click the occupied cell outside the thin seat/tabletop geometry.
    await canvas.scrollIntoViewIfNeeded()
    // The inspector changes canvas size during initialization. Use the mounted
    // camera so the click follows its actual projection after layout settles.
    const point = await projectBattlefield(page, {x: prop.position.x - 9.1, y: 0, z: prop.position.z - 9.1})
    await page.mouse.click(point.x, point.y)
    await expect(tools.getByText(`Selected prop: ${prop.id}`, { exact: true })).toBeVisible()
    const floating=page.getByRole('toolbar',{name:prop.type+' controls',exact:true});await expect(floating).toBeVisible();for(const name of ['Move','Rotate','Scale','Duplicate','Delete','Properties'])await expect(floating.getByRole('button',{name,exact:true})).toBeEnabled()
    await expect(tools.locator('[data-section=generate-dungeon]')).toBeHidden()
    if(prop.id==='chair'){
      await floating.getByRole('button',{name:'Nudge Y',exact:true}).click()
      await floating.getByRole('button',{name:'Y increase',exact:true}).click()
      await floating.getByRole('button',{name:'Done',exact:true}).click()
      await floating.getByRole('button',{name:'Scale',exact:true}).click()
      await floating.getByRole('button',{name:'Scale increase',exact:true}).click()
      await floating.getByRole('button',{name:'Done',exact:true}).click()
      await floating.getByRole('button',{name:'Rename',exact:true}).click()
      await floating.getByLabel('Name',{exact:true}).fill('Oak chair')
      await floating.getByRole('button',{name:'Save name',exact:true}).click()
      await expect(tools.getByRole('heading',{name:'Oak chair',exact:true})).toBeVisible()
    }
    await tools.getByRole('button', { name: 'Rotate selected object', exact: true }).click()
    await tools.getByRole('button',{name:'Map settings',exact:true}).click()
    await expect(tools.locator('[data-section=generate-dungeon]')).toBeVisible()
  }
  // Verify rotation changes domain state, rather than merely displaying controls.
  const downloadPromise = page.waitForEvent('download')
  await sessionAction(page,'Export encounter')
  const stream = await (await downloadPromise).createReadStream(), chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  const exported = JSON.parse(Buffer.concat(chunks).toString())
  expect(exported.dungeonMap.props.map((p: { id: string; rotation: number }) => [p.id, p.rotation])).toEqual([['chair', 90], ['table', 90]])
  expect(exported.dungeonMap.props[0]).toMatchObject({label:'Oak chair',verticalOffset:.25,scale:1.1})
})
