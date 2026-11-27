"""Build the static FileZilla upload and verify each packed GLB against its source."""
import gzip
import hashlib
import json
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

source = Path(__file__).resolve().parents[1]
output = source.parent / 'NYU-Upload-Slim' / 'PlanetParade'
folders = ['asterline', 'expanded-universe', 'ground-equipment', 'planet-art',
           'planetary-upgrades-v1', 'PlanetParade-Models', 'premium-yards',
           'shipyard-assets', 'vendor', 'wildlife']
extensions = {'.glb', '.json', '.js', '.jpg', '.png', '.webp', '.bin', '.gltf',
              '.ktx2', '.wasm', '.wav', '.ogg'}

def export(path):
    target = output / path.relative_to(source)

    if path.suffix in {'.glb', '.json'}:
        original = path.read_bytes()
        target = target.with_suffix(target.suffix + '.bin')
        target.write_bytes(gzip.compress(original, compresslevel=6, mtime=0))
        if gzip.decompress(target.read_bytes()) != original:
            raise ValueError(f'Invalid model export: {target}')
    else:
        shutil.copy2(path, target)

if __name__ == '__main__':
    files = [p for name in folders for p in (source / name).rglob('*')
             if p.is_file() and p.suffix.lower() in extensions]
    files.extend(p for p in source.glob('*.js') if p.name != 'survey-comparison.js')
    files.append(source / 'style.css')
    review_files = {
        'planet-art/flora/flora-preview.png',
        'planet-art/geology/landmark-comparison.jpg',
        'planet-art/trees/specimen-sheet.jpg',
        'planet-art/weather/weather-components.jpg',
    }
    review_dir = source / 'planet-art/nocturne/DreamscapeAssets/Previews'
    files = [p for p in files if not p.is_relative_to(review_dir)
             and p.relative_to(source).as_posix() not in review_files]

    # Preserve every model URL while storing only one copy of identical GLB bytes.
    aliases, originals, unique = {}, {}, []
    for path in sorted(files):
        if path.suffix == '.glb':
            digest = hashlib.sha256(path.read_bytes()).digest()
            relative = path.relative_to(source).as_posix()
            if digest in originals:
                aliases[relative] = originals[digest]
                continue
            originals[digest] = relative
        unique.append(path)
    files = unique
    for parent in sorted({(output / p.relative_to(source)).parent for p in files}):
        parent.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(export, files))
    loader = (source / 'tools/compact-model-loader.js').read_text(encoding='utf-8-sig')
    (output / 'compact-model-loader.js').write_text(loader.replace('/* alias table */ {}', json.dumps(aliases)), encoding='utf-8')
    html = (source / 'index.html').read_bytes()
    marker = b'<script src="./vendor/aframe.min.js">'
    assert marker in html
    (output / 'index.html').write_bytes(html.replace(marker, b'<script src="./compact-model-loader.js"></script>\n  '+marker, 1))
    print('Verified', sum(p.suffix=='.glb' for p in files), 'packed models in', output)

