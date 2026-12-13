import * as T from 'three'
import type { Conditions } from '../lib/conditions'
import { Atmosphere } from './atmosphere'
import { lighting } from './lighting'
import { elevation, unit, vignetteRadius, west } from './valley'
import { buildModel, landmark } from './model'

export class Town3D {
  private model = buildModel()
  private camera = new T.OrthographicCamera(-11, 11, 7.5, -7.5, 0.1, 80)
  private ray = new T.Raycaster()
  private renderer: T.WebGLRenderer
  private sun = new T.DirectionalLight('#fffbef', 2.55)
  private ambient = new T.HemisphereLight('#e1efff', '#d8d6c9', 1.63)
  private lamps = this.model.lamps
  private sky = new Atmosphere(this.model.ground.geometry, this.model.texture)
  private width = 0
  private height = 0
  private target = new T.Vector3(0, 0.86, 0)
  private span = 15
  private pointer = new T.Vector2()
  private angle = NaN
  private flight?: { start: number; duration: number; from: T.Vector3; to: T.Vector3; initial: number; span: number }
  private focusPoint: { x: number; z: number } | null = null
  private zoom = 1

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    const { shadowMap } = this.renderer
    shadowMap.enabled = true
    shadowMap.type = T.PCFSoftShadowMap
    // Recompute the shadow map only when local sunlight changes.
    shadowMap.autoUpdate = false
    shadowMap.needsUpdate = true
    const { sun } = this
    sun.position.set(-12, 20, 9)
    sun.castShadow = true
    sun.shadow.mapSize.set(1536, 1536)
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 10, bottom: -10, near: 1, far: 50 })
    sun.shadow.bias = -0.00025
    sun.shadow.normalBias = 0.025
    this.model.scene.add(this.camera, sun, sun.target, this.ambient)
  }

  setConditions(conditions: Conditions) {
    const { day, gold, glow, fog } = lighting(conditions, this.sun, this.ambient)
    this.model.windowGlow.value = this.lamps.material.uniforms.glow.value = glow
    this.lamps.visible = glow > 0
    this.model.ground.material.lightMapIntensity = glow * 3.15
    this.model.scene.fog = fog ? new T.Fog(day > 0.5 ? '#cfdadf' : '#536786', 25, 53) : null
    this.renderer.shadowMap.needsUpdate = true
    this.sky.setSky(conditions, day, gold, this.sun.position)
    this.angle = NaN
  }

  get animationInterval() {
    return this.sky.interval
  }

  resize(width: number, height: number) {
    if (!height || !width || (this.width === width && this.height === height)) return
    this.width = width
    this.height = height
    const ratio = Math.min(Math.max(window.devicePixelRatio, 1.5), 2, 2000 / Math.max(width, height))
    this.renderer.setSize(Math.round(width * ratio), Math.round(height * ratio), false)
    this.angle = NaN
  }

  focus(place: { x: number; z: number } | null, zoom: number, animate: boolean) {
    if (this.focusPoint === place && this.zoom === zoom && Number.isFinite(this.angle)) return
    this.focusPoint = place
    this.zoom = zoom
    const to = place
      ? new T.Vector3((place.x - west) / unit, (elevation(place.x, place.z) + 7) / unit, place.z / unit)
      : new T.Vector3(0, 0.86, 0)
    // Frame a complete block on the short side in portrait.
    const span = place ? (3.15 * Math.max(1, (0.78 * this.height) / this.width)) / zoom : 15
    if (animate && place) {
      const duration = this.target.distanceTo(to) < 0.1 ? 245 : 480
      this.flight = { from: this.target.clone(), to, start: performance.now(), duration, initial: this.span, span }
    } else {
      this.flight = undefined
      this.target.copy(to)
      this.span = span
    }
    this.angle = NaN
  }

  render(angle: number, motion: boolean) {
    const dirty = !!this.flight || this.angle !== angle
    if (!this.height || (!dirty && (!motion || !this.animationInterval))) return false
    if (!dirty) {
      this.sky.render(this.renderer, this.model.scene, this.camera, false, motion)
      return false
    }
    this.angle = angle
    if (this.flight) {
      const { from, to, start, duration, initial, span } = this.flight
      const t = T.MathUtils.smoothstep(performance.now() - start, 0, duration)
      this.target.lerpVectors(from, to, t)
      this.span = T.MathUtils.lerp(initial, span, t)
      if (t === 1) this.flight = undefined
    }
    // Let the outer neighbourhoods come into focus during the flight in.
    this.model.fadeStart.value = T.MathUtils.lerp(0.84, 0.62, T.MathUtils.smoothstep(this.span, 7, 15))
    const { camera, target } = this
    const h = this.span / 2,
      w = (h * this.width) / this.height
    camera.left = -w
    camera.right = w
    camera.top = h
    camera.bottom = -h
    camera.updateProjectionMatrix()
    camera.position.set(30 * Math.sin(angle), 21.54, 30 * Math.cos(angle)).add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    this.sky.frameView(camera, !!this.focusPoint)
    this.lamps.material.uniforms.size.value = T.MathUtils.clamp(
      (this.renderer.domElement.height * 0.21) / this.span,
      6,
      48,
    )
    if (this.animationInterval) this.sky.render(this.renderer, this.model.scene, camera, true, motion)
    else this.renderer.render(this.model.scene, camera)
    return !!this.flight
  }

  pick(x: number, y: number) {
    this.ray.setFromCamera(this.pointer.set(x * 2 - 1, 1 - y * 2), this.camera)
    const { ground } = this.model
    const hit = this.ray.intersectObject(ground, false)[0]
    if (!hit) return null
    const point = ground.worldToLocal(hit.point)
    if (vignetteRadius(point.x, point.z) > 0.9) return null
    return { x: point.x, z: point.z, name: landmark(point.x, point.z) }
  }

  dispose() {
    this.sky.dispose()
    this.lamps.geometry.dispose()
    this.lamps.material.dispose()
    this.model.scene.traverse((obj) => {
      if (obj instanceof T.InstancedMesh) obj.dispose()
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        for (const material of [obj.material].flat()) material.dispose()
      }
    })
    this.model.texture.dispose()
    this.model.lightMap.dispose()
    this.sun.shadow.dispose()
    this.renderer.dispose()
  }
}
