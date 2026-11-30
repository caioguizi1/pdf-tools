"""Gera as fotos sintéticas dos testes (e2e/fixtures/mesa.jpg, claro.jpg, semPapel.jpg).
Folha A4 fictícia projetada por uma câmera de verdade (perspectiva), sobre mesa de madeira ou fundo claro,
com sombra, luz desigual e ruído. Uso: python3 scripts/gerar-fotos.py (precisa de Pillow e numpy)."""
import math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, F = 1200, 900, 1000
random.seed(1); np.random.seed(1)

def fonte(tam, negrito=False):
    for f in (['/usr/share/fonts/opentype/inter/Inter-Bold.otf'] if negrito else ['/usr/share/fonts/opentype/inter/Inter-Regular.otf']) + ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try: return ImageFont.truetype(f, tam)
        except OSError: pass
    return ImageFont.load_default()

def papel():
    p = Image.new('RGB', (840, 1188), (246, 244, 238)); d = ImageDraw.Draw(p)
    d.text((70, 70), 'COMPROVANTE (EXEMPLO)', font=fonte(44, True), fill=(20, 20, 20))
    for i in range(24): d.text((70, 170 + i * 40), ('Linha de texto fictícia número %d com informações ' % (i + 1))[:random.randint(30, 50)], font=fonte(26), fill=(40, 40, 45))
    return p

def projeta(rx, ry, rz, dist=600):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    pts = []
    for a, b in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
        x, y, z = a * 105, b * 148.5, 0
        x, y = x * cz - y * sz, x * sz + y * cz
        y, z = y * cx - z * sx, y * sx + z * cx
        x, z = x * cy + z * sy, -x * sy + z * cy
        z += dist; pts.append((W / 2 + F * x / z, H / 2 + F * y / z))
    return pts

def coef(src, dst):
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()

def cena(fundo, quad, nome):
    base = fundo.copy()
    p = papel(); c = coef([(0, 0), (840, 0), (840, 1188), (0, 1188)], quad)
    folha = p.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    masc = Image.new('L', p.size, 255).transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    sombra = masc.filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.45))
    base.paste((0, 0, 0), (9, 12), sombra.crop((0, 0, W - 9, H - 12)))
    base.paste(folha, (0, 0), masc)
    luz = Image.linear_gradient('L').resize((W, H)).rotate(30)
    base = Image.composite(base, base.point(lambda v: int(v * 0.8)), luz)
    a = np.array(base).astype(np.int16) + np.random.randint(-10, 10, (H, W, 3))
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'e2e/fixtures/{nome}.jpg', quality=72, optimize=True)
    print(nome, [(round(x / W, 3), round(y / H, 3)) for x, y in quad])

madeira = Image.new('RGB', (W, H)); d = ImageDraw.Draw(madeira)
for y in range(H): d.line([(0, y), (W, y)], fill=(110 + int(20 * math.sin(y / 9)), 72 + int(12 * math.sin(y / 9)), 40))
cena(madeira, projeta(0.55, 0.12, 0.1), 'mesa')
cena(Image.new('RGB', (W, H), (178, 178, 184)), projeta(0.4, -0.1, -0.22), 'claro')
Image.new('RGB', (W, H), (90, 140, 200)).save('e2e/fixtures/semPapel.jpg', quality=80)
