import * as T from 'three'
import tile from '../data/las-vegas.json'
import { elevation, unit, west, vignetteRadius } from './valley'

// The mapped streams run downstream in point order. Bake distance along the
// channel and signed distance from its centreline once, in local metres.
function channels(terrain: T.BufferGeometry) {
  // Two metres per texel. Each 16 m occupancy cell covers 8 by 8 texels.
  const size = 1024
  const data = new Uint8Array(size * size * 4)
  const bounds = new Uint8Array(128 * 128)
  const samples: T.Vector3[] = []
  for (const stream of tile.streams) {
    const curve = new T.CatmullRomCurve3(stream.map(([x, z]) => new T.Vector3(x, 0, z)))
    const points = curve.getSpacedPoints(Math.ceil(curve.getLength() / 5))
    let distance = 0
    for (let i = 1; i < points.length; i++) {
      const { x, z } = points[i - 1]
      const dx = points[i].x - x,
        dz = points[i].z - z
      const length = Math.hypot(dx, dz)
      if (!length) continue
      if (i % 4 === 0 && vignetteRadius(x, z) < 0.95)
        samples.push(new T.Vector3((x - west) / unit, elevation(x, z) / unit, z / unit))
      const col = Math.floor((x + 1280) / 2),
        row = Math.floor((z + 1024) / 2)
      for (let v = Math.max(0, row - 13); v <= Math.min(size - 1, row + 13); v++) {
        for (let u = Math.max(0, col - 13); u <= Math.min(size - 1, col + 13); u++) {
          const a = u * 2 + 1 - 1280 - x,
            b = v * 2 + 1 - 1024 - z
          const t = T.MathUtils.clamp((a * dx + b * dz) / (length * length), 0, 1)
          const bank = Math.hypot(a - t * dx, b - t * dz)
          const k = (v * size + u) * 4
          if (bank > 19 || 255 - bank * 12 <= data[k + 3]) continue
          // Split distance over RG so filtering still interpolates across byte boundaries.
          const along = Math.round((distance + t * length) * 8)
          data[k] = along >> 8
          data[k + 1] = along & 255
          data[k + 2] = 128 + Math.sign(b * dx - a * dz) * bank * 6
          data[k + 3] = 255 - bank * 12
          bounds[(v >> 3) * 128 + (u >> 3)] = 1
        }
      }
      distance += length
    }
  }

  // Reuse just the valley triangles touching water. Matching the original
  // vertices also lets the cached terrain depth hide water under buildings.
  const index: number[] = []
  const position = terrain.getAttribute('position')
  const faces = terrain.getIndex()!.array
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      c = faces[i + 2]
    const ax = position.getX(a),
      bx = position.getX(b),
      cx = position.getX(c)
    const az = position.getZ(a),
      bz = position.getZ(b),
      cz = position.getZ(c)
    const left = Math.floor((Math.min(ax, bx, cx) + 1280) / 16)
    const right = Math.floor((Math.max(ax, bx, cx) + 1280) / 16)
    const top = Math.floor((Math.min(az, bz, cz) + 1024) / 16)
    const bottom = Math.floor((Math.max(az, bz, cz) + 1024) / 16)
    outer: for (let v = Math.max(0, top); v <= Math.min(127, bottom); v++) {
      for (let u = Math.max(0, left); u <= Math.min(127, right); u++) {
        if (!bounds[v * 128 + u]) continue
        index.push(a, b, c)
        break outer
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', terrain.getAttribute('uv'))
  geometry.setIndex(index)
  const texture = new T.DataTexture(data, size, size)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return { geometry, texture, samples }
}

const fountain = new T.Vector3((-100 - west) / unit, (elevation(-100, 181) + 12.8) / unit, 181 / unit)

function jets(time: T.Uniform<number>, day: T.Uniform<number>) {
  const geometry = new T.BufferGeometry()
  const particles = []
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    for (let j = 0; j < 32; j++) particles.push(Math.sin(a), j / 32, Math.cos(a))
    // Impact points expand into rings on the lower basin.
    particles.push(Math.sin(a), 1, Math.cos(a))
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(particles, 3))
  const material = new T.ShaderMaterial({
    uniforms: { time, day, pixels: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time, pixels;
      varying float fade, ring;
      void main() {
        ring = step(1.,position.y);
        float pulse = time * .72 + position.x * .38;
        float t = fract(position.y + pulse + .008 * sin(float(gl_VertexID)*1.5));
        vec3 p = vec3(position.x, 0., position.z) * (5.4 + mix(t,1.,ring)*5.);
        p.y = ring > .5 ? .28 : (1.-t) * (10.5 + t * (28. + 2.*sin(3.*pulse)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        gl_PointSize = clamp(pixels * mix(1.15 - .45*t,1.+t*5.,ring), 1., 48.);
        fade = mix(.88-.45*t, .9*(1.-t), ring);
      }`,
    fragmentShader: `
      uniform float day;
      varying float fade, ring;
      void main() {
        vec2 uv = gl_PointCoord - .5;
        float d = length(uv * vec2(1., 1.+ring*.72));
        float shape = ring > .5 ? 1.-smoothstep(.015,.1,abs(d-.39)) : 1.-smoothstep(.18,.5,d);
        gl_FragColor = vec4(mix(vec3(.38,.83,1.), vec3(.87,1.,1.),day), fade * shape);
      }`,
  })
  const spray = new T.Points(geometry, material)
  spray.position.copy(fountain)
  spray.scale.setScalar(1 / unit)
  spray.frustumCulled = false
  return spray
}

export class Water {
  private time = new T.Uniform(0)
  private day = new T.Uniform(1)
  private rain = new T.Uniform(0)
  private glint = new T.Uniform(new T.Color())
  private spray = jets(this.time, this.day)
  private stream: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  private flow: T.DataTexture
  private samples: T.Vector3[]
  private clip = new T.Vector3()

  constructor(scene: T.Scene, ground: T.BufferGeometry, plan: T.Texture, target: T.WebGLRenderTarget) {
    const { geometry, texture, samples } = channels(ground)
    this.flow = texture
    this.samples = samples
    const material = new T.ShaderMaterial({
      uniforms: {
        time: this.time,
        day: this.day,
        rain: this.rain,
        glint: this.glint,
        flow: { value: texture },
        plan: { value: plan },
        view: { value: target.texture },
      },
      // The cached scene and this surface use the same orthographic projection.
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      depthWrite: false,
      vertexShader: `
        varying vec2 metres, roadUV, screen;
        void main() {
          metres = position.xz;
          roadUV = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          screen = gl_Position.xy * .5 + .5;
        }`,
      fragmentShader: `
        uniform sampler2D flow, plan, view;
        uniform mat4 projectionMatrix;
        uniform float time, day, rain;
        uniform vec3 glint;
        varying vec2 metres, roadUV, screen;
        void main() {
          vec4 channel = texture2D(flow, (metres + vec2(1280.,1024.)) / 2048.);
          if (channel.a < .13) discard;
          float s = dot(channel.rg,vec2(256.,1.)) * (255./8.);
          float lateral = (channel.b*255.-128.)/6.;
          float width = 12.4 + sin(s*.068)*1.1 + sin(s*.173)*.65 + .34*sin(s*.71 + lateral);
          float bank = (1.-channel.a)*255./12./width;
          // Road paint is opaque. Leave crossings intact above the current.
          float mask = (1.-smoothstep(1.,1.17,bank)) * (1.-texture2D(plan,roadUV).a);
          if (mask < .01) discard;
          vec4 under = texture2D(view,screen);
          if (under.a < .01) discard;

          float t = time * (1. + rain*.45);
          float drift = s - 8.*t;
          float eddy = sin(drift*.17 + lateral*.34) + .6*sin(s*.43 - t*2.1);
          float phase = drift + 1.3*eddy + 1.6*sin(lateral*.55+s*.13-t) + 3.*bank*bank;
          float wave = sin(phase*.47) + .53*sin(phase*.97+lateral*.4-t)
                     + .42*sin(s*.31-lateral*.91-1.4*t+eddy);
          float swell = sin(s*.18 - t*1.6 + sin(lateral*.27)) * .5+.5;
          float crest = smoothstep(.86,1.58,wave);
          float foam = smoothstep(.61,.94,bank) * smoothstep(.08,.83,swell+.24*wave);
          vec3 deep = mix(vec3(.008,.064,.16),vec3(.012,.27,.38),day);
          vec3 shallow = mix(vec3(.025,.162,.26),vec3(.072,.51,.52),day);
          vec3 water = mix(deep,shallow,clamp(.65*bank+.38*swell+.13*wave,0.,1.));

          // Sample the far bank in the current view, breaking up its reflection
          // into small bands. Scene colours are linear and premultiplied.
          vec2 pixel = 1./vec2(textureSize(view,0));
          vec2 shift = vec2(wave*1.6, 13.+swell*14.+wave*2.5) * .5 * vec2(projectionMatrix[0][0],projectionMatrix[1][1]) / ${unit}.;
          vec3 reflected = texture2D(view,clamp(screen+shift,pixel,1.-pixel)).rgb;
          water = mix(water,reflected,.18) + reflected*crest*.43;
          float streak = smoothstep(.12,.94,sin(s*.081+lateral*.48-t*.69 + eddy));
          float sparkle = smoothstep(.31,.96,sin(phase*.54-lateral*.33+time));
          water += glint * (.66*crest*streak + .28*foam + .06*wave*wave*sparkle);
          // Break streetlight reflections into short warm ribbons after dark.
          float amber = max(0., reflected.r - reflected.b);
          water += vec3(1.,.46,.08) * amber * (1.-day) * (1.+swell);
          float edge = smoothstep(.81,1.03,bank);
          water = mix(water,under.rgb/under.a * vec3(.45,.58,.51),edge);
          gl_FragColor = vec4(mix(under.rgb/under.a,water,mask),under.a);
          #include <colorspace_fragment>
          gl_FragColor.rgb *= under.a;
        }`,
    })
    this.stream = new T.Mesh(geometry, material)
    this.stream.scale.setScalar(1 / unit)
    this.stream.position.x = -west / unit
    this.stream.renderOrder = 1
    scene.add(this.stream, this.spray)
  }

  setSky(day: number, gold: number, rain: boolean) {
    this.day.value = day
    this.rain.value = rain ? 1 : 0
    this.glint.value.set('#87ccff').lerp(new T.Color('#eaffff'), day).lerp(new T.Color('#ffd695'), gold)
  }

  frame(camera: T.OrthographicCamera, time: number, height: number) {
    this.time.value = time
    this.spray.material.uniforms.pixels.value = height / (camera.top * 2 * unit)
  }

  visible(camera: T.OrthographicCamera) {
    const inFrame = (point: T.Vector3) => {
      const p = this.clip.copy(point).project(camera)
      return Math.abs(p.x) < 1.15 && Math.abs(p.y) < 1.15
    }
    this.spray.visible = camera.top < 4 && inFrame(fountain)
    this.stream.visible = this.samples.some(inFrame)
    return this.spray.visible || this.stream.visible
  }

  dispose() {
    this.stream.geometry.dispose()
    this.stream.material.dispose()
    this.spray.geometry.dispose()
    this.spray.material.dispose()
    this.flow.dispose()
  }
}
