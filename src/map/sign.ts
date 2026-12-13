import * as T from 'three'

// Freestanding painted letters in the plaza. The outlines share one geometry.
const outlines: Record<string, number[]> = {
  L: [0, 0, 0, 10, 2.5, 10, 2.5, 2.3, 7, 2.3, 7, 0],
  A: [0, 0, 2.4, 10, 5.6, 10, 8, 0, 5.5, 0, 5, 2, 3, 2, 2.5, 0],
  S: [
    0, 0, 0, 2.3, 5.5, 2.3, 5.5, 4, 1.7, 4, 0, 5.5, 0, 8.3, 1.7, 10, 8, 10, 8, 7.7, 2.5, 7.7, 2.5, 6, 6.3, 6, 8, 4.3, 8, 1.6, 6.4,
    0,
  ],
  V: [0, 10, 2.5, 10, 4, 3.6, 5.5, 10, 8, 10, 5.6, 0, 2.4, 0],
  E: [0, 0, 0, 10, 8, 10, 8, 7.7, 2.5, 7.7, 2.5, 6, 7, 6, 7, 4, 2.5, 4, 2.5, 2.3, 8, 2.3, 8, 0],
  G: [1.7, 0, 0, 1.7, 0, 8.3, 1.7, 10, 8, 10, 8, 7.7, 2.5, 7.7, 2.5, 2.3, 5.5, 2.3, 5.5, 4, 4, 4, 4, 6, 8, 6, 8, 0],
}

export function lasVegasSign() {
  const positions: number[] = [],
    colors: number[] = []
  const palette = ['#ef402c', '#f4ae18', '#1a99cf', '#ffffff', '#34af70', '#ec4f73', '#8952bf', '#ff7531', '#2195d6']
  const points = (coords: number[]) =>
    Array.from({ length: coords.length / 2 }, (_, i) => new T.Vector2(coords[2 * i], coords[2 * i + 1]))
  for (const [i, ch] of Array.from('LAS VEGAS').entries()) {
    if (ch === ' ') continue
    const shape = new T.Shape(points(outlines[ch]))
    if (ch === 'A') shape.holes.push(new T.Path(points([3.25, 4, 4.75, 4, 4, 7])))
    const geometry = new T.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false })
    const { position } = geometry.attributes
    const color = new T.Color(palette[i])
    for (let v = 0; v < position.count; v++) {
      positions.push(position.getX(v) + (i - 4) * 9 - 4, position.getY(v), position.getZ(v))
      colors.push(color.r, color.g, color.b)
    }
    geometry.dispose()
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true }))
}
