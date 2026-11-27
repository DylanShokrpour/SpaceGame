"""Generate a packaging contact sheet; requires Pillow."""
import json
import math
import pathlib
from PIL import Image, ImageOps, ImageDraw, ImageFont

root = pathlib.Path(__file__).resolve().parents[1]
rows = json.loads((root/'Manifests'/'asset_catalog.json').read_text())['assets']
cols = 4 if len(rows) >= 8 else 3
g, w, h = 22, 380, 270
board = Image.new('RGB', (cols*(w+g)+g, math.ceil(len(rows)/cols)*(h+g)+126), '#151222')
d = ImageDraw.Draw(board)
def font(sz, bold=False):
    p = '/usr/share/fonts/truetype/dejavu/DejaVuSans' + ('-Bold' if bold else '') + '.ttf'
    return ImageFont.truetype(p, sz)
d.text((g, 21), 'DREAMSCAPE', '#f1e5fa', font=font(32, True))
d.text((g+1, 70), f"LIMINAL NOCTURNE   /   {len(rows):02d} BLENDER ASSETS", '#ada1c0', font=font(17))
for idx, row in enumerate(rows):
    x, y = g+(idx%cols)*(w+g), 106+(idx//cols)*(h+g)
    d.rounded_rectangle((x,y,x+w,y+h), 10, '#201a30')
    full = Image.open(root/row['preview']).convert('RGBA')
    fg = ImageOps.contain(full,(w-12, h-63), Image.Resampling.LANCZOS)
    board.paste(fg, (x+(w-fg.width)//2, y+6+(h-63-fg.height)//2), fg)
    label = row['name']
    size = 18
    while size>11 and d.textlength(label,font=font(size,True)) > w-22:
        size -= 1
    d.text((x+11,y+h-50), label, '#f0e3f6',font=font(size,True))
    d.text((x+11,y+h-24), f"{row['category']}   /   {row['glb_stats']['triangles']:,} triangles", '#9dc3c6',font=font(13))
board.save(root/'Previews'/'contact_sheet.jpg', quality=92, optimize=True)
