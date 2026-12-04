#!/usr/bin/env python3
"""Dev helper (not part of the build): writes specs/page-desktop.yaml and specs/page-mobile.yaml.

The page layout lives in two places that must agree: the HTML blocks in src/index.html (positions in
map millimetres, as --dx/--dy/--dw and --mx/--my/--mw) and the islands/labels in these specs. This
script keeps them in one table so the two never drift; it only prints the YAML, the build reads the YAML.
usage: python3 tools/dev/make-page-specs.py
"""
import subprocess, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]

def island(x, y, w, h, seed, pad=4.5, amp=1.2, spacing=20):
    out = subprocess.run(['node', str(ROOT / 'tools/dev/island.mjs'), str(x), str(y), str(w), str(h), seed,
                          str(pad), str(amp), str(spacing)], capture_output=True, text=True, check=True)
    return out.stdout.strip()

def ring(pts):
    return '[' + ', '.join('[%s, %s]' % (p[0], p[1]) for p in pts) + ']'

def flow(items, indent='    '):
    return '\n'.join(indent + '- { ' + ', '.join('%s: %s' % (k, v) for k, v in items) + ' }' for items in [items]) if False else None

def block(name, x, y, w, h, seed, pad=4.5, amp=1.2, spacing=20, comment=''):
    return (comment + '\n' if comment else '') + '    - { name: %s, pts: %s }' % (name, island(x, y, w, h, seed, pad, amp, spacing))

def el(id_, type_, x, y, scale):
    return '  - { id: %s, type: %s, x: %s, y: %s, scale: %s }' % (id_, type_, x, y, scale)

def wave(x, y, scale=0.8, count=2):
    return '    - { x: %s, y: %s, scale: %s, count: %s }' % (x, y, scale, count)

def label(id_, text, x, y, size, align='left', kind=None, face=None):
    parts = ['id: ' + id_, 'text: "' + text + '"']
    if kind: parts.append('kind: ' + kind)
    if face: parts.append('face: ' + face)
    parts += ['x: %s' % x, 'y: %s' % y, 'size: %s' % size, 'align: ' + align, 'fixed: true']
    return '  - { ' + ', '.join(parts) + ' }'

# ─────────────────────────────────────────────────────────────── desktop (300 mm wide)
D = {
    'hero': (23, 117, 130), 'plate': (181.1, 55.1, 107.8), 'agent': (22, 184, 256),
    'step1': (20, 305, 70), 'step2': (115, 305, 70), 'step3': (210, 305, 70),
    'step4': (115, 378, 70), 'step5': (210, 378, 70),
    'fact-geo': (20, 479, 112), 'fact-ill': (158, 479, 122), 'fact-styles': (20, 619, 260),
    'fact-type': (20, 701, 70), 'fact-layout': (115, 701, 70), 'fact-deps': (210, 701, 70),
    'card1': (20, 781, 70), 'card2': (115, 781, 70), 'card3': (210, 781, 70),
    'quick': (20, 893, 122), 'made': (166, 893, 114), 'colophon': (20, 976, 260),
}
DH = 999
D_LAND = '\n'.join([
    block('hero', 16, 62, 136, 94, 'hero', pad=5, amp=1.5, comment='  # hero: headline + lede'),
    block('plate-caption', 182, 155.5, 106, 8.5, 'cap', pad=3.5, amp=0.5, spacing=14, comment='  # caption slip tucked under Plate I'),
    block('agent', 18, 180, 264, 74, 'agent', pad=5, amp=1.5, comment='  # copy for your agent'),
    block('title-loop', 104, 270, 92, 8, 't1', pad=3, amp=0.5, spacing=14, comment='  # section titles sit on their own islets'),
    block('step1', 16, 294, 78, 54, 's1', pad=5, amp=1.5), block('step2', 111, 294, 78, 54, 's2', pad=5, amp=1.5), block('step3', 206, 294, 78, 54, 's3', pad=5, amp=1.5),
    block('step4', 111, 367, 78, 66, 's4', pad=5, amp=1.5), block('step5', 206, 367, 78, 48, 's5', pad=5, amp=1.5),
    block('title-kit', 113, 454.5, 74, 8, 't2', pad=3, amp=0.5, spacing=14),
    block('fact-geo', 16, 475, 120, 64, 'g1', pad=5, amp=1.5), block('fact-ill', 154, 475, 130, 124, 'g2', pad=5, amp=1.5),
    block('fact-styles', 16, 615, 268, 62, 'g3', pad=5, amp=1.5),
    block('fact-type', 16, 697, 78, 40, 'g4', pad=5, amp=1.5), block('fact-layout', 111, 697, 78, 40, 'g5', pad=5, amp=1.5), block('fact-deps', 206, 697, 78, 40, 'g6', pad=5, amp=1.5),
    block('title-ask', 119, 756.5, 62, 8, 't3', pad=3, amp=0.5, spacing=14),
    block('card1', 16, 777, 78, 90, 'c1', pad=5, amp=1.5), block('card2', 111, 777, 78, 90, 'c2', pad=5, amp=1.5), block('card3', 206, 777, 78, 90, 'c3', pad=5, amp=1.5),
    block('quick', 16, 889, 130, 62, 'q1', pad=5, amp=1.5), block('made', 162, 889, 122, 49, 'q2', pad=5, amp=1.5),
    block('colophon', 16, 972, 268, 16, 'q3', pad=4, amp=0.8),
    '    # a skerry in the Sea of Data\n    - { name: skerry, pts: [[129.5, 566], [132.5, 561], [139, 560.5], [143, 565], [141, 571], [134, 572]] }',
])
D_ELEMS = '\n'.join([
    el('sailboat', 'sailboat', 232, 41, 0.55),
    el('balloon', 'hotAirBalloon', 212, 47, 0.5),
    el('crane', 'crane', 168, 86, 0.5),
    el('fish-hero', 'fish', 168, 126, 0.6),
    el('fish-agent', 'fish', 118, 169, 0.6),
    el('whale', 'whale', 76, 420, 0.55),
    el('ship', 'ship', 34, 595, 0.6),
    el('koi', 'koi', 118, 593, 0.9),
    el('pine', 'pine', 136, 569.5, 0.45),
    el('fish-ask', 'fish', 150, 878, 0.6),
])
D_WAVES = '\n'.join([
    wave(122, 40, 0.8), wave(160, 34, 0.7),
    wave(56, 167, 0.8),
    wave(22, 559, 0.7), wave(68, 601, 0.8),
    wave(150, 687, 0.7), wave(150, 748, 0.6),
    wave(150, 963.5, 0.7),
])
D_LABELS = '\n'.join([
    label('h1', 'Hand-drawn', 22, 76, 13, face='serif-bold'),
    label('h2', 'maps, drawn', 22, 93, 13, face='serif-bold'),
    label('h3', 'by your agent.', 22, 110, 13, face='serif-bold'),
    label('sea-top', 'A CHART OF THE KIT ITSELF', 176, 24, 3.2, 'center', 'sea'),
    label('t-loop', 'How an agent calls it', 150, 277.5, 6.5, 'center', face='serif-bold'),
    label('s1', '1. Inspect', 20, 301, 4.4, face='serif-bold'),
    label('s2', '2. Write the spec', 115, 301, 4.4, face='serif-bold'),
    label('s3', '3. Plan', 210, 301, 4.4, face='serif-bold'),
    label('s4', '4. Render and read', 115, 374, 4.4, face='serif-bold'),
    label('s5', '5. Fix and finish', 210, 374, 4.4, face='serif-bold'),
    label('sea-loop', 'until overlapCount is 0', 58, 386, 3.0, 'center', 'sea'),
    label('t-kit', "What's in the kit", 150, 462, 6.5, 'center', face='serif-bold'),
    label('sea-data', 'THE SEA OF DATA', 92, 561, 3.0, 'center', 'sea'),
    label('t-ask', 'Ask for a map', 150, 764, 6.5, 'center', face='serif-bold'),
])

DESKTOP = f"""# The whole desktop page as one kit map: 300 mm wide, {DH} mm tall.
# Every island below is the parchment a text block of src/index.html sits on (same millimetre grid).
# Rendered by: npx handdrawn-map render specs/page-desktop.yaml -o build/png/map-desktop.png --ppm 6
schemaVersion: 1
meta:
  id: page-desktop
  title: handdrawn-map-kit — desktop chart
  lang: en
  seed: page-desktop-1
canvas:
  w: 300
  h: {DH}
  ppm: 6
  border: true
style:
  preset: vintage-atlas
geo:
  waterlines: true
  land:
{D_LAND}
layers:
  routes:
    # step 5 loops back to step 1
    - pts: [[203, 424], [160, 444], [100, 442], [46, 425], [24, 393], [30, 358]]
  waves:
{D_WAVES}
elements:
{D_ELEMS}
labels:
{D_LABELS}
cartouche:
  x: 12
  y: 11
  w: 92
  h: 26
  country: handdrawn-map-kit
  subtitle: Maps drawn by your agent
  facts: []
  legend: []
compass:
  x: 268
  y: 27
  r: 6.5
insets:
  # frame of Plate I (the Japan render sits inside it, see src/index.html #plate)
  - {{ id: plate, x: 180, y: 54, w: 110, h: 100.2 }}
layout:
  autoPlace: false
  avoidOverlap: false
  padding: 1.5
"""

# ─────────────────────────────────────────────────────────────── mobile (100 mm wide)
M = {
    'hero': (13, 104, 74), 'plate': (13.1, 208.1, 73.8), 'agent': (13, 316, 74),
    'step1': (13, 590, 74), 'step2': (13, 653, 74), 'step3': (13, 715, 74),
    'step4': (13, 782, 74), 'step5': (13, 869, 74),
    'fact-geo': (13, 958, 74), 'fact-ill': (13, 1071, 74), 'fact-styles': (13, 1208, 74),
    'fact-type': (13, 1327, 74), 'fact-layout': (13, 1370, 74), 'fact-deps': (13, 1419, 74),
    'card1': (13, 1491, 74), 'card2': (13, 1606, 74), 'card3': (13, 1725, 74),
    'quick': (13, 1842, 74), 'made': (13, 1944, 74), 'colophon': (13, 2048, 74),
}
MH = 2096
M_LAND = '\n'.join([
    block('hero', 11, 64, 78, 132, 'm-hero', pad=2.5, amp=0.8, spacing=14, comment='  # hero: headline + lede'),
    block('plate-caption', 11, 278.5, 78, 18, 'm-cap', pad=2.5, amp=0.6, spacing=14, comment='  # caption slip under Plate I'),
    block('agent', 11, 313.5, 78, 221, 'm-agent', pad=2.5, amp=0.8, spacing=14, comment='  # copy for your agent'),
    block('title-loop', 13, 554.5, 74, 7, 'm-t1', pad=2, amp=0.35, spacing=12),
    block('loop-a', 11, 574, 78, 180, 'm-a', pad=2.5, amp=0.8, spacing=14),
    block('loop-b', 11, 768, 78, 147, 'm-b', pad=2.5, amp=0.8, spacing=14),
    block('title-kit', 20.6, 933.5, 58.8, 7, 'm-t2', pad=2, amp=0.35, spacing=12),
    block('fact-geo', 11, 955, 78, 96, 'm-g1', pad=2.5, amp=0.8, spacing=14),
    block('fact-ill', 11, 1068, 78, 120, 'm-g2', pad=2.5, amp=0.8, spacing=14),
    block('fact-styles', 11, 1205, 78, 102, 'm-g3', pad=2.5, amp=0.8, spacing=14),
    block('fact-small', 11, 1324, 78, 124, 'm-g4', pad=2.5, amp=0.8, spacing=14),
    block('title-ask', 25.6, 1468.5, 48.7, 7, 'm-t3', pad=2, amp=0.35, spacing=12),
    block('card1', 11, 1488, 78, 100, 'm-c1', pad=2.5, amp=0.8, spacing=14),
    block('card2', 11, 1603, 78, 104, 'm-c2', pad=2.5, amp=0.8, spacing=14),
    block('card3', 11, 1722, 78, 100, 'm-c3', pad=2.5, amp=0.8, spacing=14),
    block('quick', 11, 1839, 78, 88, 'm-q1', pad=2.5, amp=0.8, spacing=14),
    block('made', 11, 1941, 78, 83, 'm-q2', pad=2.5, amp=0.8, spacing=14),
    block('colophon', 11, 2045, 78, 41, 'm-q3', pad=2.5, amp=0.8, spacing=14),
])
M_ELEMS = '\n'.join([
    el('fish-plate', 'fish', 70, 203, 0.45),
    el('ship', 'ship', 26, 549, 0.45),
    el('koi', 'koi', 34, 760.5, 0.8),
    el('whale', 'whale', 34, 928, 0.45),
    el('fish-card', 'fish', 50, 1597, 0.4),
    el('fish-made', 'fish', 50, 1934, 0.4),
])
M_WAVES = '\n'.join([
    wave(14, 46, 0.55), wave(26, 203, 0.55),
    wave(40, 306, 0.5),
    wave(58, 546, 0.6),
    wave(62, 759.5, 0.6),
    wave(64, 925, 0.6),
    wave(44, 1060, 0.6),
    wave(44, 1196.5, 0.5),
    wave(44, 1315.5, 0.5),
    wave(44, 1458.5, 0.6),
    wave(40, 1717, 0.5),
    wave(44, 1832, 0.6),
    wave(44, 2034.5, 0.6),
])
M_LABELS = '\n'.join([
    label('h1', 'Hand-drawn', 14, 74, 7.8, face='serif-bold'),
    label('h2', 'maps, drawn', 14, 85.5, 7.8, face='serif-bold'),
    label('h3', 'by your agent.', 14, 97, 7.8, face='serif-bold'),
    label('sea-top', 'A CHART OF THE KIT ITSELF', 33, 52.5, 2.2, 'center', 'sea'),
    label('t-loop', 'How an agent calls it', 50, 560.6, 5.6, 'center', face='serif-bold'),
    label('s1', '1. Inspect', 14, 586, 3.9, face='serif-bold'),
    label('s2', '2. Write the spec', 14, 649, 3.9, face='serif-bold'),
    label('s3', '3. Plan', 14, 711, 3.9, face='serif-bold'),
    label('s4', '4. Render and read', 14, 780, 3.9, face='serif-bold'),
    label('s5', '5. Fix and finish', 14, 865, 3.9, face='serif-bold'),
    label('t-kit', "What's in the kit", 50, 939.6, 5.6, 'center', face='serif-bold'),
    label('t-ask', 'Ask for a map', 50, 1474.6, 5.6, 'center', face='serif-bold'),
])

MOBILE = f"""# The whole phone page as one kit map: 100 mm wide, {MH} mm tall (portrait).
# Rendered by: npx handdrawn-map render specs/page-mobile.yaml -o build/png/map-mobile.png --ppm 6
schemaVersion: 1
meta:
  id: page-mobile
  title: handdrawn-map-kit — phone chart
  lang: en
  seed: page-mobile-1
canvas:
  w: 100
  h: {MH}
  ppm: 6
  border: true
style:
  preset: vintage-atlas
geo:
  waterlines: true
  land:
{M_LAND}
layers:
  waves:
{M_WAVES}
elements:
{M_ELEMS}
labels:
{M_LABELS}
cartouche:
  x: 9
  y: 9
  w: 70
  h: 26
  country: handdrawn-map-kit
  subtitle: Maps drawn by your agent
  facts: []
  legend: []
compass:
  x: 78
  y: 49
  r: 4.4
insets:
  # frame of Plate I (the Japan render sits inside it, see src/index.html #plate)
  - {{ id: plate, x: 12, y: 207, w: 76, h: 69.3 }}
layout:
  autoPlace: false
  avoidOverlap: false
  padding: 1.5
"""

(ROOT / 'specs/page-desktop.yaml').write_text(DESKTOP)
(ROOT / 'specs/page-mobile.yaml').write_text(MOBILE)

# keep the block coordinates in src/index.html in step with the tables above
html = (ROOT / 'src/index.html').read_text()
for i in set(D) | set(M):
    dx, dy, dw = D[i]
    mx, my, mw = M[i]
    pat = re.compile(r'(id="%s" class="b [^"]*" style=")--dx:[^;]+;--dy:[^;]+;--dw:[^;]+;--mx:[^;]+;--my:[^;]+;--mw:[^;"]+(")' % re.escape(i))
    html, n = pat.subn(lambda m: m.group(1) + '--dx:%s;--dy:%s;--dw:%s;--mx:%s;--my:%s;--mw:%s' % (dx, dy, dw, mx, my, mw) + m.group(2), html)
    assert n == 1, i
(ROOT / 'src/index.html').write_text(html)
print('wrote specs/page-desktop.yaml (%d mm), specs/page-mobile.yaml (%d mm)' % (DH, MH))
