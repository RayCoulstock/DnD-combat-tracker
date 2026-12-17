import {test,expect} from '@playwright/test'
import {sessionAction} from './shell-helpers'
import {battlefieldView,projectBattlefield} from './workspace-helpers'

test('battle camera shortcuts orbit and zoom, and combatants have a selection wheel',async({page})=>{
  await page.goto('/')
  const chooser=page.waitForEvent('filechooser')
  await sessionAction(page,'Import encounter')
  await (await chooser).setFiles({
    name:'token-wheel.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({version:1,round:1,
      combatants:[{id:'scout',name:'Scout',side:'hero',initiative:12,hp:10,maxHp:10,ac:13,conditions:[],saves:[],actions:[]}],
      battleMap:{width:20,height:20,tokens:{scout:{x:8,z:8}}},
    })),
  })
  await page.getByRole('button',{name:'Battle map',exact:true}).click()
  const original=await battlefieldView(page)
  const distance=async()=>{
    const camera=await battlefieldView(page)
    return Math.hypot(...camera.position.map((value:number,index:number)=>value-camera.target[index]))
  }
  const initialDistance=await distance()
  await page.keyboard.press('q')
  await expect.poll(async()=>(await battlefieldView(page)).position).not.toEqual(original.position)
  expect((await battlefieldView(page)).target).toEqual(original.target)
  await page.keyboard.press('e')
  await expect.poll(async()=>Math.abs((await battlefieldView(page)).position[0]-original.position[0])).toBeLessThan(.01)
  await page.keyboard.press('z')
  await expect.poll(distance).toBeGreaterThan(initialDistance)
  const zoomedOut=await distance()
  await page.keyboard.press('c')
  await expect.poll(distance).toBeLessThan(zoomedOut)

  await page.locator('.map-initiative-list').getByRole('button',{name:'Scout',exact:true}).click()
  const wheel=page.getByRole('toolbar',{name:'Scout controls',exact:true})
  await expect(wheel).toHaveClass(/grimoire-wheel/)
  await wheel.getByRole('button',{name:'Nudge X',exact:true}).click()
  await wheel.getByRole('button',{name:'X increase',exact:true}).click()
  await wheel.getByRole('button',{name:'Done',exact:true}).click()
  await wheel.getByRole('button',{name:'Rename',exact:true}).click()
  await wheel.getByLabel('Name',{exact:true}).fill('Captain Scout')
  await wheel.getByRole('button',{name:'Save name',exact:true}).click()
  await expect(page.getByRole('toolbar',{name:'Captain Scout controls',exact:true})).toBeVisible()

  const overhead=await battlefieldView(page)
  await page.getByRole('button',{name:'Token-eye view',exact:true}).click()
  await expect(page.getByRole('status',{name:'Active tool hint'})).toContainText('Captain Scout · Drag to look around')
  await expect.poll(async()=>(await battlefieldView(page)).position).toEqual([-.5,1,-1.5])
  const marker={x:3,y:1,z:1}
  const beforeLook=await projectBattlefield(page,marker)
  const area=await page.getByTestId('token-eye-look-area').boundingBox()
  expect(area).not.toBeNull()
  const x=area!.x+area!.width/2,y=area!.y+area!.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+100,y+40,{steps:5})
  await page.mouse.up()
  await expect.poll(()=>projectBattlefield(page,marker)).not.toEqual(beforeLook)
  expect((await battlefieldView(page)).position).toEqual([-.5,1,-1.5])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('token-eye-look-area')).toHaveCount(0)
  await expect.poll(async()=>(await battlefieldView(page)).position.map((value:number)=>Math.round(value*1000))).toEqual(
    overhead.position.map((value:number)=>Math.round(value*1000)),
  )

  const download=page.waitForEvent('download')
  await sessionAction(page,'Export encounter')
  const stream=await (await download).createReadStream(),chunks:Buffer[]=[]
  for await(const chunk of stream)chunks.push(Buffer.from(chunk))
  const saved=JSON.parse(Buffer.concat(chunks).toString())
  expect(saved.battleMap.tokens.scout).toEqual({x:9,z:8})
})
