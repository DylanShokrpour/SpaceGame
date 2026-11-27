"""Offline geometry optimizations for the static game export."""
from array import array
import json
import math
import struct


def round_mesh_geometry(data):
    """Round dedicated position and normal attributes within a bounded local error."""
    header_size = struct.unpack_from('<I', data, 12)[0]
    model = json.loads(data[20:20 + header_size])
    binary_start = 28 + header_size
    result = bytearray(data)
    accessors = model['accessors']
    uses = {}
    for accessor in accessors:
        view = accessor.get('bufferView')
        uses[view] = uses.get(view, 0) + 1
    visited = set()
    for mesh in model['meshes']:
        for primitive in mesh['primitives']:
            for kind in ('POSITION', 'NORMAL'):
                idx = primitive['attributes'].get(kind)
                if idx is None:
                    continue
                if idx in visited:
                    continue
                visited.add(idx)
                a = accessors[idx]
                if 'bufferView' not in a:
                    continue
                view = model['bufferViews'][a['bufferView']]
                if (uses[a['bufferView']] != 1 or view.get('byteStride', 12) != 12
                        or a.get('byteOffset') or 'sparse' in a or a['componentType'] != 5126
                        or a['type'] != 'VEC3' or view['byteLength'] != a['count'] * 12):
                    continue
                if kind == 'POSITION':
                    # At most 1/8192 of the longest dimension per coordinate.
                    extent = max(hi - lo for lo, hi in zip(a['min'], a['max']))
                    if extent <= 0:
                        continue
                    step = 2 ** (math.floor(math.log2(extent)) - 12)
                else:
                    step = 1 / 1024
                start = binary_start + view.get('byteOffset', 0)
                end = start + view['byteLength']
                values = memoryview(result)[start:end].cast('f')
                # Repeated coordinates/normals are common on the low-poly art.
                cache = {}
                for i, x in enumerate(values):
                    if x not in cache:
                        cache[x] = round(x / step) * step
                    y = cache[x]
                    if kind == 'POSITION':
                        axis = i % 3
                        lo, hi = a['min'][axis], a['max'][axis]
                        if x <= lo or x >= hi or y <= lo or y >= hi:
                            continue
                    values[i] = y
    return bytes(result)

def compact_vertex_colors(data):
    """Store linear vertex colors as normalized integers for the GPU."""
    header = struct.unpack_from('<I', data, 12)[0]
    model = json.loads(data[20:20 + header])
    source = memoryview(data)[28 + header:]
    replacement = {}
    colors = {p['attributes']['COLOR_0'] for m in model['meshes'] for p in m['primitives']}
    for index in colors:
        a = model['accessors'][index]
        vid = a['bufferView']
        v = model['bufferViews'][vid]
        channels = {'VEC3': 3, 'VEC4': 4}.get(a['type'])
        if (not channels or a['componentType'] != 5126 or a.get('byteOffset')
                or 'sparse' in a or 'byteStride' in v or 'min' in a or 'max' in a
                or v['byteLength'] != a['count'] * channels * 4
                or sum(x.get('bufferView') == vid for x in model['accessors']) != 1):
            continue
        start = v.get('byteOffset', 0)
        floats = source[start:start + v['byteLength']].cast('f')
        palette = set(floats)
        if not all(0 <= x <= 1 for x in palette):
            continue
        # 16-bit linear color protects the dark gradients. Row padding keeps
        # each vertex aligned to four bytes, including three-channel colors.
        encoded = {x: round(x * 65535) for x in palette}
        row = bytearray(a['count'] * 8)
        values = memoryview(row).cast('H')
        for c in range(channels):
            values[c::4] = array('H', (encoded[x] for x in floats[c::channels]))
        replacement[vid] = row
        a.update(componentType=5123, normalized=True)
        v['byteStride'] = 8

    if not replacement:
        return data
    binary = bytearray()
    for vid, v in enumerate(model['bufferViews']):
        start = v.get('byteOffset', 0)
        body = replacement.get(vid, source[start:start + v['byteLength']])
        v.update(byteOffset=len(binary), byteLength=len(body))
        binary.extend(body)
        binary.extend(bytes(-len(binary) % 4))
    return encode_glb(model, binary)

def share_identical_view_bytes(data):
    """Reuse identical regions of the BIN chunk while keeping every glTF index."""
    header = struct.unpack_from('<I', data, 12)[0]
    model = json.loads(data[20:20 + header])
    if len(model.get('buffers', [])) != 1 or 'uri' in model['buffers'][0]:
        return data
    source = data[28 + header:]
    binary = bytearray()
    offsets = {}
    shared = False
    for view in model.get('bufferViews', []):
        if view.get('extensions'):
            return data
        start = view.get('byteOffset', 0)
        body = source[start:start + view['byteLength']]
        if body in offsets:
            shared = True
        else:
            offsets[body] = len(binary)
            binary.extend(body)
            binary.extend(bytes(-len(binary) % 4))
        view['byteOffset'] = offsets[body]
    if not shared:
        return data
    return encode_glb(model, binary)


def encode_glb(model, binary):
    model['buffers'][0]['byteLength'] = len(binary)
    doc = json.dumps(model, separators=(',', ':')).encode()
    doc += b' ' * (-len(doc) % 4)
    return (struct.pack('<4sIIII', b'glTF', 2, 28 + len(doc) + len(binary), len(doc), 0x4e4f534a)
            + doc + struct.pack('<II', len(binary), 0x004e4942) + binary)
