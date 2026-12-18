"""Export the static game. Each pack member decompresses independently."""
import gzip
import hashlib
import json
import re
import shutil
from pathlib import Path
from hazard_geometry import round_mesh_geometry, compact_vertex_colors, share_identical_view_bytes

root = Path(__file__).resolve().parents[1]
out = root.parent / 'NYU-PlanetParade-Upload' / 'PlanetParade'
packs = out / 'packs'
packs.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / 'index.html', out / 'index.html')
shutil.copytree(root / 'landing', out / 'landing', dirs_exist_ok=True)
html = (root / 'game.html').read_text(encoding='utf-8')
scripts = [name.split('?', 1)[0] for name in re.findall(r'<script src="\./([^"]+)"', html)]
styles = [name.split('?', 1)[0] for name in re.findall(r'<link rel="stylesheet" href="\./([^"]+)"', html)]
scripts += ['survey-water-worker.js', 'planet-art/weather/weather-module.js',
            'wildlife/integration/modular-selection.js', 'wildlife/integration/regional-material-reference.js']
for name in dict.fromkeys(scripts + styles):
    dest = out / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / name, dest)

shutil.copytree(root / 'assets', out / 'assets', dirs_exist_ok=True,
                ignore=shutil.ignore_patterns('*.zip', '*.md'))
for audio in [root / 'echobrainz-casino-funk-584685.mp3', root / 'Space.mp3', root / 'audio/victory.mp3', root / 'audio/achievement.mp3', root / 'audio/lobby.mp3', root / 'audio/click.mp3', root / 'audio/hit.wav', *(root / 'planet-art/original/public/music').glob('*.mp3')]:
    dest = out / audio.relative_to(root)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(audio, dest)

tables = [
    'specialized-ships/specialized-ships','outposts/faction-outposts','outposts/outpost-loot-art',
    'outposts/faction-soldiers','outposts/soldier-combat','outposts/specialized-ship-integration',
    'asterline/shipyard-assets', 'asterline/shipyard-scene',
    'ground-equipment/ground-equipment-art', 'premium-yards/shipyard-environments',
    'shipyard-assets/ship-parts', 'planetary-upgrades-v1/planetary-upgrades-art',
    'planetary-upgrades-v1/mount-compatibility', 'wildlife/procedural-creatures',
    'wildlife/modular-wildlife', 'wildlife/regions/regional-adaptations',
    'planet-art/planet-art-manifest', 'planet-art/catalog/original-assets', 'planet-art/geology/catalog',
    'planet-art/orbital/orbital-planet-art', 'planet-art/orbital/presets/planet-art-styles',
    'planet-art/orbital/presets/weather-optics',
]
code = '\n'.join((root / name).read_text(encoding='utf-8-sig', errors='replace') for name in scripts if not name.startswith('vendor/'))
tables += ['expanded-universe/' + s for s in set(re.findall(r"universeTable\('([^']+)'\)", code))]
members = {root / (name + '.json') for name in tables}
catalog = json.loads((root / 'planet-art/catalog/original-assets.json').read_bytes())
themes = json.loads((root / 'planet-art/planet-art-manifest.json').read_bytes())['themes']
for row in catalog['assets']:
    if row['biome'] in themes or (row['pack'] == 'nocturne' and row['family'] in ('flora', 'landmark') and not row['id'].endswith('_lod1')):
        members.add(root / row['path'])
# Other systems also use a few original models, including relic effects.
for directory in ['planet-art/original', 'planet-art/nocturne']:
    for path in (root / directory).rglob('*.glb'):
        if path.relative_to(root).as_posix() in code:
            members.add(path)
layout = json.loads((root / 'asterline/shipyard-scene.json').read_bytes())
kit = json.loads((root / 'asterline/shipyard-assets.json').read_bytes())
active = {row['assetId'] for row in layout['objects'] if row['scope'] == 'default'}
members.update(root / 'asterline' / row['glb'] for row in kit['assets'] if row['id'] in active)
universe_records = '\n'.join(p.read_text(encoding='utf-8-sig') for p in members if p.suffix == '.json' and p.parent.name == 'expanded-universe')
for directory in ['specialized-ships','outposts/ships/abilities','outposts/models/architecture','outposts/models/security','outposts/models/anatomy','outposts/models/combat','planet-art/flora','planet-art/geology','planet-art/orbital','planet-art/trees',
                  'planet-art/weather','PlanetParade-Models','expanded-universe','ground-equipment',
                  'planetary-upgrades-v1','premium-yards','shipyard-assets','wildlife']:
    for model in (root / directory).rglob('*.glb'):
        if directory == 'planet-art/flora' and model.parent.name != 'modules':
            continue
        if directory == 'planet-art/trees' and model.parent.name != 'parts':
            continue
        if directory == 'expanded-universe' and model.relative_to(root / directory).as_posix() not in universe_records:
            continue
        members.add(model)
for pattern in ['wildlife/regions/masks/*.png','premium-yards/environments/*/shop-preview.webp','textures/*']:
    for image in root.glob(pattern):
        if not image.is_file():
            continue
        dest = out / image.relative_to(root)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(image, dest)

index, seen, pending = {}, {}, []
payload = bytearray()
def flush():
    if not pending:
        return
    name = hashlib.sha256(payload).hexdigest()[:20] + '.bin'
    target = packs / name
    target.write_bytes(payload)
    stored = target.read_bytes()
    for expected, start, length in pending:
        assert hashlib.sha256(gzip.decompress(stored[start:start + length])).digest() == expected
    for relative, start, length in offsets:
        index[relative] = [name, start, length]
    offsets.clear()
    payload.clear()
    pending.clear()

offsets = []
duplicates = {}
color_bytes_saved = 0
color_models = 0
for path in sorted(members, key=lambda p: (p.suffix, p.as_posix())):
    data = path.read_bytes()
    key = hashlib.sha256(data).digest()
    relative = path.relative_to(root).as_posix()
    if key in seen:
        duplicates[relative] = seen[key]
        continue
    seen[key] = relative
    packed = gzip.compress(data, compresslevel=6, mtime=0)
    if relative.startswith('PlanetParade-Models/') and path.suffix == '.glb':
        candidate = round_mesh_geometry(data)
        smaller = gzip.compress(candidate, compresslevel=6, mtime=0)
        if len(smaller) < len(packed):
            packed, data = smaller, candidate
        colored = compact_vertex_colors(data)
        if len(colored) < len(data):
            color_pack = gzip.compress(colored, compresslevel=6, mtime=0)
            if len(color_pack) <= len(packed):
                color_models += 1
                color_bytes_saved += len(data) - len(colored)
                data, packed = colored, color_pack
    if path.suffix == '.glb' and relative.startswith(('planet-art/', 'wildlife/', 'expanded-universe/ecosystem/')):
        # Surface palettes match exact color swatches. Keep authored colors intact.
        candidate = share_identical_view_bytes(round_mesh_geometry(data))
        smaller = gzip.compress(candidate, compresslevel=6, mtime=0)
        if len(smaller) < len(packed):
            data, packed = candidate, smaller
    if len(payload) + len(packed) > 6_000_000:
        flush()
    pending.append((hashlib.sha256(data).digest(), len(payload), len(packed)))
    offsets.append((relative, len(payload), len(packed)))
    payload.extend(packed)
flush()
for alias, canonical in duplicates.items():
    index[alias] = index[canonical]
loader = (root / 'tools/pack-loader.js').read_text(encoding='utf-8-sig')
(out / 'pack-loader.js').write_text(loader.replace('/* asset index */ {}', json.dumps(index, separators=(',', ':'))), encoding='utf-8')
marker_match = re.search(r'<script src="\./vendor/aframe\.min\.js(?:\?[^\"]*)?">', html)
assert marker_match, 'Missing A-Frame script in game.html'
marker = marker_match.group(0)
(out / 'game.html').write_text(html.replace(marker, '<script src="./pack-loader.js?v=heat1"></script>\n  ' + marker, 1), encoding='utf-8')
print('Smaller decoded GLBs:', color_models, 'models,', color_bytes_saved, 'bytes saved')
print('Verified', len(index), 'asset URLs;', len(set(v[0] for v in index.values())), 'packs')
print('Upload folder:', out)


# Remove superseded packs produced by this builder when rebuilding this export.
active_packs = {entry[0] for entry in index.values()}
assert packs.resolve().is_relative_to(out.resolve()), 'Pack cleanup must stay inside the upload folder'
for old in packs.glob('*.bin'):
    if old.name not in active_packs and old.stem == hashlib.sha256(old.read_bytes()).hexdigest()[:20]:
        old.unlink()
