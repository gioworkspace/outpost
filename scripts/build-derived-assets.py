"""Derives layout crops from the approved kit references (no regeneration, no new art).
Usage: python3 -I scripts/build-derived-assets.py <kit_dir> <user_icon.png>
- Secondary headers: approved reference crops (x 25→684, y 85→N, scaled to the 852px originals) that include
  the page icon/title/subtitle row the supplied header_*.png crops stop short of.
- Carte subtitle typo "Vue géographiques" → "Vue géographique": the trailing "s" glyph is covered with
  neighbouring background pixels from the same image.
- App icons: the user-supplied OUTPOST icon, cropped to its rounded-square artwork; corners outside the
  artwork are filled with its own edge colour (iOS applies its own mask).
"""
import sys
from PIL import Image
kit, icon = sys.argv[1], sys.argv[2]
R = f'{kit}/references/'
OUT = 'app/public/assets/derived/'
s = 852 / 709
boxes = {'radar': (25, 85, 684, 425), 'news': (25, 85, 684, 436), 'prep': (25, 85, 684, 410), 'carte': (25, 85, 684, 397)}
for k, (x0, y0, x1, y1) in boxes.items():
    im = Image.open(R + f'{k}_original.png').convert('RGB')
    if k == 'carte':
        # glyph "s" spans x 387..394 (original px) in the subtitle band y ~440..470; background sample at x 397..404
        ya, yb = round(366 * s), round(391 * s)
        patch = im.crop((396, ya, 404, yb))
        im.paste(patch, (386, ya))
        im.paste(patch.crop((0, 0, 2, yb - ya)), (394, ya))
    im.crop((round(x0 * s), round(y0 * s), round(x1 * s), round(y1 * s))).save(OUT + f'header_{k}_full.png', optimize=True)

src = Image.open(icon).convert('RGB')
# Rounded-square artwork bounds measured on the supplied 1254² image (black margin outside).
art = src.crop((80, 82, 1175, 1177))
w, h = art.size
px = art.load()
edge = (4, 30, 40)  # dark teal matching the artwork frame; only visible in thin corner slivers under the iOS mask
for y in range(h):
    for x in range(w):
        r, g, b = px[x, y]
        if r + g + b < 30 and (x < 260 or x > w - 260) and (y < 260 or y > h - 260):
            px[x, y] = edge
for size, name in [(180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png'), (1024, 'icon-1024.png')]:
    art.resize((size, size), Image.LANCZOS).save(f'app/public/icons/{name}', optimize=True)
# maskable: artwork scaled into the 80% safe zone on its edge colour
m = Image.new('RGB', (512, 512), edge)
m.paste(art.resize((440, 440), Image.LANCZOS), (36, 36))
m.save('app/public/icons/icon-maskable-512.png', optimize=True)
print('ok', edge)
