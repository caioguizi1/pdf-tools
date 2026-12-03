"""Banco de fotos difíceis para medir a detecção do papel (e2e/fixtures/cenas/*.jpg + cenas.json com os cantos certos).
Documentos fictícios projetados por uma câmera de verdade (perspectiva) em fundos que enganam: mesa clara, mesa branca,
sombra forte, toalha xadrez, piso, papel com foto/logo, recibo estreito, folha bem girada e luz amarelada.
Uso: python3 scripts/gerar-cenas.py (precisa de Pillow e numpy)."""
import json, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, F = 1200, 1600, 1400  # foto em pé, como no celular
OUT = 'e2e/fixtures/cenas'
os.makedirs(OUT, exist_ok=True)
random.seed(7); np.random.seed(7)

def fonte(tam, negrito=False):
    for f in (['/usr/share/fonts/opentype/inter/Inter-Bold.otf'] if negrito else ['/usr/share/fonts/opentype/inter/Inter-Regular.otf']) + ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try: return ImageFont.truetype(f, tam)
        except OSError: pass
    return ImageFont.load_default()

def documento(w=840, h=1188, cor=(247, 245, 240), logo=False, recibo=False):
    p = Image.new('RGB', (w, h), cor); d = ImageDraw.Draw(p)
    m = 50 if recibo else 70
    d.text((m, m), 'RECIBO (EXEMPLO)' if recibo else 'DECLARAÇÃO (EXEMPLO)', font=fonte(34 if recibo else 44, True), fill=(20, 20, 24))
    y = m + 90
    if logo:
        d.rectangle([w - 300, 60, w - 70, 260], fill=(30, 80, 160)); d.ellipse([w - 260, 90, w - 110, 230], fill=(240, 190, 40))
        d.rectangle([m, y + 10, w - m, y + 330], fill=(70, 110, 90)); y += 370
    linhas = 34 if recibo else 22
    for i in range(linhas):
        d.text((m, y), ('Linha de texto fictícia número %d com informações do documento ' % (i + 1))[:random.randint(22 if recibo else 30, 30 if recibo else 52)], font=fonte(24), fill=(45, 45, 50))
        y += 36 if recibo else 40
    if not recibo:
        d.line([(m, h - 180), (m + 300, h - 180)], fill=(30, 30, 30), width=2); d.text((m, h - 170), 'Assinatura', font=fonte(22), fill=(80, 80, 80))
    return p

def projeta(rx, ry, rz, meia_w=105, meia_h=148.5, dist=520, dx=0, dy=0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    pts = []
    for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        x, y, z = a * meia_w, b * meia_h, 0
        x, y = x * cz - y * sz, x * sz + y * cz
        y, z = y * cx - z * sx, y * sx + z * cx
        x, z = x * cy + z * sy, -x * sy + z * cy
        z += dist; pts.append((W / 2 + dx + F * x / z, H / 2 + dy + F * y / z))
    return pts

def coef(src, dst):
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()

def fundo(tipo):
    f = Image.new('RGB', (W, H)); d = ImageDraw.Draw(f)
    if tipo == 'madeira':
        for y in range(H): d.line([(0, y), (W, y)], fill=(118 + int(18 * math.sin(y / 11) + 8 * math.sin(y / 3.1)), 78 + int(10 * math.sin(y / 11)), 44))
    elif tipo == 'clara':  # mesa bege clara
        f.paste((206, 196, 178), (0, 0, W, H))
    elif tipo == 'branca':  # mesa quase branca: papel e mesa quase da mesma cor
        f.paste((226, 226, 222), (0, 0, W, H))
    elif tipo == 'xadrez':
        for y in range(0, H, 60):
            for x in range(0, W, 60): d.rectangle([x, y, x + 59, y + 59], fill=(170, 40, 45) if (x // 60 + y // 60) % 2 else (235, 228, 220))
    elif tipo == 'piso':
        f.paste((150, 150, 150), (0, 0, W, H))
        for y in range(0, H, 200): d.line([(0, y), (W, y)], fill=(95, 95, 95), width=5)
        for x in range(0, W, 200): d.line([(x, 0), (x, H)], fill=(95, 95, 95), width=5)
    elif tipo == 'escura':
        f.paste((38, 40, 46), (0, 0, W, H))
    return f

def cena(nome, tipo_fundo, quad, doc, sombra_forte=False, luz=1.0, amarela=False, ruido=9):
    base = fundo(tipo_fundo)
    c = coef([(0, 0), (doc.width, 0), (doc.width, doc.height), (0, doc.height)], quad)
    folha = doc.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    masc = Image.new('L', doc.size, 255).transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    sombra = masc.filter(ImageFilter.GaussianBlur(16)).point(lambda v: int(v * 0.4))
    base.paste((0, 0, 0), (10, 14), sombra.crop((0, 0, W - 10, H - 14)))
    base.paste(folha, (0, 0), masc)
    a = np.array(base).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W]
    grad = 0.78 + 0.22 * (xx / W * 0.6 + yy / H * 0.4)  # luz desigual
    if sombra_forte:  # sombra da mão/celular cobrindo parte da folha
        cxs, cys = W * 0.72, H * 0.62
        grad *= 1 - 0.42 * np.exp(-(((xx - cxs) / (W * 0.28)) ** 2 + ((yy - cys) / (H * 0.2)) ** 2))
    a *= (grad * luz)[..., None]
    if amarela: a *= np.array([1.0, 0.92, 0.72])
    a += np.random.normal(0, ruido, a.shape)
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    img.save(f'{OUT}/{nome}.jpg', quality=78, optimize=True)
    return {'arquivo': f'{nome}.jpg', 'cantos': [[round(x / W, 4), round(y / H, 4)] for x, y in quad]}

gab = []
gab.append(cena('madeira', 'madeira', projeta(0.45, 0.1, 0.08), documento()))
gab.append(cena('mesa-clara', 'clara', projeta(0.38, -0.12, -0.15), documento()))
gab.append(cena('mesa-branca', 'branca', projeta(0.3, 0.08, 0.05, dist=560), documento(), ruido=6))
gab.append(cena('sombra', 'madeira', projeta(0.4, -0.05, 0.12), documento(), sombra_forte=True))
gab.append(cena('xadrez', 'xadrez', projeta(0.42, 0.14, -0.1, dist=600), documento()))
gab.append(cena('piso', 'piso', projeta(0.5, 0.0, 0.3, dist=560), documento()))
gab.append(cena('com-foto', 'escura', projeta(0.35, 0.1, -0.06), documento(logo=True)))
gab.append(cena('recibo', 'madeira', projeta(0.3, -0.08, 0.1, meia_w=55, meia_h=150), documento(440, 1200, recibo=True)))
gab.append(cena('girada', 'escura', projeta(0.2, 0.05, 0.62, dist=640), documento()))
gab.append(cena('luz-amarela', 'clara', projeta(0.5, 0.15, 0.04), documento(), amarela=True, luz=0.85))
gab.append(cena('perto', 'madeira', projeta(0.15, 0.05, 0.02, dist=420), documento()))
json.dump(gab, open(f'{OUT}/cenas.json', 'w'), indent=1)

# exemplo mostrado no app antes de ter foto (Fotos para PDF): pequeno, vai junto no app
random.seed(3)
ex = cena('_exemplo', 'madeira', projeta(0.42, 0.12, 0.09, dist=540), documento(), ruido=6)
Image.open(f'{OUT}/_exemplo.jpg').resize((600, 800), Image.LANCZOS).save('src/assets/exemplo.jpg', quality=82, optimize=True)
os.remove(f'{OUT}/_exemplo.jpg')
for g in gab: print(g['arquivo'], g['cantos'])
