// Extracts detailed (1:10m) Central American countries from world-atlas for the close-up map.
// Run: node scripts/build-region.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { feature, mesh } from 'topojson-client'

const world = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-10m.json', import.meta.url)))
const IDS = new Set(['340', '320', '222', '558', '084']) // HN, GT, SV, NI, BZ
const geoms = world.objects.countries.geometries.filter((g) => IDS.has(g.id))
const round = (c) => (typeof c[0] === 'number' ? [+c[0].toFixed(4), +c[1].toFixed(4)] : c.map(round))
const fc = feature(world, { type: 'GeometryCollection', geometries: geoms })
fc.features.forEach((f) => { f.geometry.coordinates = round(f.geometry.coordinates); f.properties = { id: f.id } })
const borders = mesh(world, { type: 'GeometryCollection', geometries: geoms }, (a, b) => a !== b)
borders.coordinates = round(borders.coordinates)
writeFileSync(new URL('../src/data/region-10m.json', import.meta.url), JSON.stringify({ countries: fc, borders }))
console.log('ok')
