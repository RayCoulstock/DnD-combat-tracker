import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { OrbitControls } from 'three-stdlib'

export interface TokenEyeView {
  id: string | number
  position: [number, number, number]
}

export default function TokenEyeCamera({position, controlsRef, lookArea}: {
  position: TokenEyeView['position']
  controlsRef: RefObject<OrbitControls | null>
  lookArea: RefObject<HTMLDivElement | null>
}) {
  const camera=useThree(state=>state.camera)
  const invalidate=useThree(state=>state.invalidate)
  const angles=useRef({yaw:0,pitch:0})
  const lookAt=useRef(new Vector3())

  useLayoutEffect(()=>{
    const controls=controlsRef.current, area=lookArea.current
    if(!controls||!area)return
    const savedPosition=camera.position.clone(), savedTarget=controls.target.clone()
    const direction=camera.getWorldDirection(new Vector3())
    angles.current={yaw:Math.atan2(-direction.x,-direction.z),pitch:0}
    let drag:{id:number;x:number;y:number}|undefined
    const start=(event:PointerEvent)=>{
      if(event.button!==0||drag)return
      area.setPointerCapture(event.pointerId)
      drag={id:event.pointerId,x:event.clientX,y:event.clientY}
    }
    const move=(event:PointerEvent)=>{
      if(!drag||drag.id!==event.pointerId)return
      angles.current.yaw-=(event.clientX-drag.x)*.004
      angles.current.pitch=Math.max(-1.45,Math.min(1.45,angles.current.pitch-(event.clientY-drag.y)*.004))
      drag={id:event.pointerId,x:event.clientX,y:event.clientY}
      invalidate()
    }
    const stop=()=>{drag=undefined}
    area.addEventListener('pointerdown',start)
    area.addEventListener('pointermove',move)
    area.addEventListener('lostpointercapture',stop)
    invalidate()
    return ()=>{
      area.removeEventListener('pointerdown',start)
      area.removeEventListener('pointermove',move)
      area.removeEventListener('lostpointercapture',stop)
      if(drag&&area.hasPointerCapture(drag.id))area.releasePointerCapture(drag.id)
      camera.position.copy(savedPosition)
      controls.target.copy(savedTarget)
      controls.update()
      invalidate()
    }
  },[camera,controlsRef,invalidate,lookArea])

  useFrame(()=>{
    const {yaw,pitch}=angles.current, horizontal=Math.cos(pitch)
    camera.position.set(...position)
    lookAt.current.set(-Math.sin(yaw)*horizontal,Math.sin(pitch),-Math.cos(yaw)*horizontal).add(camera.position)
    camera.lookAt(lookAt.current)
  })
  return null
}
