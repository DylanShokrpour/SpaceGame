#!/usr/bin/env python3
"""Build the catalog and check embedded GLB structure, assets and PNGs."""
import collections
import hashlib
import json
import pathlib
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CATEGORIES = ('Environments', 'Architecture', 'DreamObjects', 'Nature', 'Interiors', 'Landmarks')
MODE_TRIANGLES = 4

def parse_glb(path):
    raw = path.read_bytes()
    if len(raw) < 20:
        raise ValueError('missing GLB header')
    magic, version, total = struct.unpack_from('<4sII', raw)
    if (magic, version, total) != (b'glTF', 2, len(raw)):
        raise ValueError('invalid GLB v2 header')
    offset, chunks = 12, {}
    while offset + 8 <= len(raw):
        n, kind = struct.unpack_from('<I4s', raw, offset)
        if n % 4 or offset + 8 + n > len(raw) or kind in chunks:
            raise ValueError('invalid GLB chunk')
        chunks[kind] = raw[offset + 8:offset + 8 + n]
        offset += 8 + n
    if offset != len(raw) or next(iter(chunks), None) != b'JSON':
        raise ValueError('invalid GLB chunk sequence')
    doc = json.loads(chunks[b'JSON'])
    if not doc.get('scenes') or not doc.get('meshes'):
        raise ValueError('missing scene or meshes')
    for b in doc.get('buffers', []):
        if 'uri' in b or b['byteLength'] > len(chunks.get(b'BIN\0', b'')):
            raise ValueError('missing embedded buffer')
    for v in doc.get('bufferViews', []):
        b = doc['buffers'][v['buffer']]
        if v.get('byteOffset', 0) + v['byteLength'] > b['byteLength']:
            raise ValueError('bufferView outside embedded data')
    for image in doc.get('images', []):
        if 'uri' in image and not image['uri'].startswith('data:'):
            raise ValueError('external image dependency')
    triangles, vertex_elements, primitives, uv_primitives = 0, 0, 0, 0
    for mesh in doc['meshes']:
        for p in mesh['primitives']:
            attrs = p['attributes']
            if 'POSITION' not in attrs or 'NORMAL' not in attrs:
                raise ValueError('primitive missing position or normal')
            pos = doc['accessors'][attrs['POSITION']]
            n = doc['accessors'][p['indices']]['count'] if 'indices' in p else pos['count']
            if p.get('mode', MODE_TRIANGLES) != MODE_TRIANGLES or n % 3:
                raise ValueError('unsupported geometry for asset kit: expected triangle lists')
            primitives += 1
            uv_primitives += 'TEXCOORD_0' in attrs
            triangles += n // 3
            vertex_elements += pos['count']
    if not triangles or uv_primitives != primitives:
        raise ValueError(f'empty or incomplete UVs ({uv_primitives}/{primitives} primitives)')
    return dict(triangles=triangles, exported_vertex_elements=vertex_elements, primitives=primitives,
                uv_primitives=uv_primitives, materials=[m.get('name', '') for m in doc.get('materials', [])],
                animations=len(doc.get('animations', [])), bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())

def to_gltf(p):
    return [p[0], p[2], -p[1]] if isinstance(p, (tuple,list)) and len(p) == 3 else None

def normalize_sockets(source):
    sockets = source.get('sockets', [])
    if isinstance(sockets, dict):
        sockets = [{'name': key, **value} for key, value in sockets.items() if isinstance(value, dict)]
    results = []
    for entry in sockets:
        if isinstance(entry, str):
            results.append(dict(name=entry, resolve='node_in_glb'))
            continue
        if not isinstance(entry, dict):
            continue
        pos = entry.get('position_gltf_xyz') or to_gltf(
            entry.get('position_blender_xyz') or entry.get('position_m') or entry.get('position'))
        direction = entry.get('outward_gltf_xyz') or to_gltf(
            entry.get('outward_blender_xyz') or entry.get('forward') or entry.get('outward'))
        row = dict(name=entry.get('name', entry.get('id', 'unnamed')), position_gltf_m=pos,
                   outward_gltf=direction)
        for key in ('purpose', 'width_m', 'height_m'):
            if key in entry:
                row[key] = entry[key]
        results.append(row)
    return results

def scan():
    rows, issues = [], []
    categories = collections.Counter()
    for cat in CATEGORIES:
        for manifest in sorted((ROOT / 'Manifests' / cat).glob('*.json')):
            aid = manifest.stem
            blend = ROOT / 'Blender' / cat / f'{aid}.blend'
            glb = ROOT / 'GLB' / cat / f'{aid}.glb'
            preview = ROOT / 'Previews' / cat / f'{aid}.png'
            try:
                source = json.loads(manifest.read_text())
                if source.get('id') != aid:
                    raise ValueError('manifest ID differs from file stem')
                info = parse_glb(glb)
                claim = source.get('triangles', source.get('triangle_count'))
                if claim != info['triangles']:
                    raise ValueError(f'manifest claims {claim} triangles; GLB has {info["triangles"]}')
                with blend.open('rb') as f:
                    sig = f.read(7)
                if not sig.startswith((b'BLENDER', b'\x28\xb5\x2f\xfd', b'\x1f\x8b\x08')):
                    raise ValueError('unknown Blender file header')
                with preview.open('rb') as f:
                    header = f.read(24)
                if header[:8] != b'\x89PNG\r\n\x1a\n' or header[12:16] != b'IHDR':
                    raise ValueError('invalid preview PNG')
                w, h = struct.unpack_from('>II', header, 16)
                if min(w, h) < 300:
                    raise ValueError(f'preview too small ({w}×{h})')
                rows.append(dict(id=aid, name=source.get('name', source.get('asset_name', aid)), category=cat,
                                 blend=blend.relative_to(ROOT).as_posix(), glb=glb.relative_to(ROOT).as_posix(),
                                 preview=preview.relative_to(ROOT).as_posix(),
                                 manifest=manifest.relative_to(ROOT).as_posix(),
                                 preview_pixels=[w, h], glb_stats=info, dimensions_as_authored=source.get('dimensions_m'),
                                 sockets_gltf=normalize_sockets(source),
                                 intended_use=source.get('procedural_use', source.get('intended_use'))))
                categories[cat] += 1
            except (OSError, ValueError, TypeError, KeyError, IndexError) as e:
                issues.append(f'{cat}/{aid}: {e}')
    for folder, ext in [('Blender', 'blend'), ('GLB', 'glb'), ('Previews', 'png')]:
        for p in sorted((ROOT / folder).glob(f'*/*.{ext}')):
            if p.parent.name in CATEGORIES and not (ROOT / 'Manifests' / p.parent.name / f'{p.stem}.json').is_file():
                issues.append(f'orphan asset file: {p.relative_to(ROOT)}')
    if len({r["id"] for r in rows}) != len(rows):
        issues.append('duplicate asset IDs')
    result = dict(schema_version=1, project='Dreamscape', category_counts=dict(categories),
                  asset_count=len(rows), issues=issues, assets=rows)
    (ROOT / 'Manifests' / 'asset_catalog.json').write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps(dict(asset_count=len(rows), category_counts=categories, issues=issues), indent=2))
    return bool(issues or not rows)

if __name__ == '__main__':
    sys.exit(scan())
