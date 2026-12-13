"""Rebuild the offline Las Vegas tile with Python 3, Pillow and Shapely 2.

Street and water geometry © OpenStreetMap contributors, ODbL 1.0.
Terrain from AWS Terrain Tiles (Terrarium), Mapzen/Tilezen, SRTM.
Coordinates are local metres east and south of the Las Vegas map pin.
Buildings are illustrative street frontage, not individual surveyed homes.
"""
import json
import math
import random
import sys
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

from PIL import Image
from shapely import LineString, Polygon, STRtree, box, get_parts
from shapely.affinity import rotate, translate

cache = Path(sys.argv[1] if len(sys.argv) > 1 else '.tanstack/town-data')
cache.mkdir(parents=True, exist_ok=True)
lon, lat = -88.070795, 14.8746482
rng = random.Random(1979)


def fetch(name, url):
    target = cache / name
    if not target.exists():
        with urlopen(Request(url, headers={'User-Agent': 'josuerhea.me/town-builder'})) as response:
            target.write_bytes(response.read())
    return target.read_bytes()


def heights():
    tiles = Image.new('RGB', (512, 256))
    for i, name in enumerate(['west', 'east']):
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/{2091+i}/3753.png'
        tiles.paste(Image.open(BytesIO(fetch(name+'.png', url))), (256*i, 0))
    dem = Image.new('F', tiles.size)
    dem.putdata([r*256 + g + b/256 - 32768 for r, g, b in tiles.getdata()])
    # Store the valley at 40 m intervals. Smooth noisy canopy and roof heights.
    x0 = ((lon/180+1)*4096-2091)*256
    z0 = ((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*4096-3753)*256
    metres = 40075017 * math.cos(math.radians(lat)) / 2**21
    grid = dem.resize((81, 65), Image.Resampling.BILINEAR,
                      (x0-1620/metres, z0-1300/metres, x0+1620/metres, z0+1300/metres))
    return [round(h) - 850 for h in grid.getdata()]


def xy(node):
    return (round((node['lon']-lon)*107600), round((lat-node['lat'])*110600))


def points(line):
    return [[round(x), round(z)] for x, z in line.coords]


def tile():
    url = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=-88.085,14.861,-88.056,14.886'
    elements = json.loads(fetch('map.json', url))['elements']
    nodes = {el['id']: xy(el) for el in elements if el['type'] == 'node'}
    boundary = box(-1550, -1220, 1280, 1220)
    streets, streams, exclusions = [], [], []
    for way in elements:
        if way['type'] != 'way':
            continue
        tags = way.get('tags', {})
        road = tags.get('highway')
        coords = [nodes[n] for n in way['nodes']]
        if tags.get('waterway') == 'stream' or road:
            for line in get_parts(LineString(coords).intersection(boundary)):
                if line.length < 4:
                    continue
                line = line.simplify(2.5)
                if road:
                    kind = 2 if road == 'secondary' else 0 if road in ('track','pedestrian','path','service') else 1
                    streets.append((kind, line))
                    exclusions.append(line.buffer([6, 9, 13][kind]))
                else:
                    streams.append(points(line))
                    exclusions.append(line.buffer(10))
        elif coords[0] == coords[-1] and ('leisure' in tags or 'amenity' in tags or 'landuse' in tags):
            exclusions.append(Polygon(coords).buffer(5))

    # Keep the civic green, school, courts and lookout clear for custom meshes.
    for x,z,w,d,a in [(-287,10,305,104,40),(-109,-19,65,72,33),(550,-500,66,66,0)]:
        exclusions.append(translate(rotate(box(-w/2,-d/2,w/2,d/2),a),x,z))
    reserved = STRtree(exclusions)
    occupied = {}
    homes = []
    for kind,line in sorted(streets,key=lambda item: -item[0]):
        if not kind:
            continue
        for side in (-1,1):
            pos = rng.uniform(9,22)
            while pos < line.length:
                cx,cz = line.interpolate(pos).coords[0]
                r = math.hypot((cx+120)/1250,cz/1040)
                width,depth = rng.randint(18,31),rng.randint(16,26)
                a,b = line.interpolate(max(0,pos-7)),line.interpolate(pos+7)
                angle = round(math.degrees(math.atan2(b.y-a.y,b.x-a.x))) + (180 if side<0 else 0)
                dist = (15 if kind==2 else 11)+depth/2
                x = round(cx+dist*math.sin(math.radians(angle)))
                z = round(cz-dist*math.cos(math.radians(angle)))
                pos += width+rng.uniform(1,7)
                if r>0.94 or (r>0.61 and rng.random()<0.52) or (x>560 and z>0) or (z<-730 and x>370):
                    continue
                lot = translate(rotate(box(-width/2,-depth/2,width/2,depth/2),angle),x,z)
                if len(reserved.query(lot,predicate='intersects')):
                    continue
                cell = x//50,z//50
                if any(lot.intersects(other) for i in range(cell[0]-1,cell[0]+2)
                       for j in range(cell[1]-1,cell[1]+2) for other in occupied.get((i,j),())):
                    continue
                occupied.setdefault(cell,[]).append(lot)
                homes.append([x,z,width,depth,angle,kind])
    return {'roads':[[k,points(line)] for k,line in streets], 'streams':streams, 'frontage':homes, 'height':heights()}


result = tile()
out = Path(__file__).resolve().parents[1]/'src/data/las-vegas.json'
out.write_text(json.dumps(result, separators=(',',':'))+'\n')
print(out, {k:len(v) for k,v in result.items()})
