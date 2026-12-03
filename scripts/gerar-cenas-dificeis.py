"""Banco de fotos MAIS difíceis, parecidas com fotos reais de celular (e2e/fixtures/cenas-dificeis):
perspectiva forte, mesa bagunçada, outra folha do lado, dedo segurando, folha curvada, pouca luz, tremida,
reflexo, folha deitada, cartão pequeno e caderno. Tudo fictício. Uso: python3 scripts/gerar-cenas-dificeis.py"""
import json, math, os, random, importlib.util
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

spec = importlib.util.spec_from_file_location('c', os.path.join(os.path.dirname(__file__), 'gerar-cenas.py'))
# reaproveita documento/projeta/coef/fonte sem rodar o banco principal
src = open(spec.origin, encoding='utf8').read().split('gab = []')[0]
g = {}; exec(compile(src, spec.origin, 'exec'), g)
documento, projeta, coef, fundo = g['documento'], g['projeta'], g['coef'], g['fundo']
OUT = 'e2e/fixtures/cenas-dificeis'; os.makedirs(OUT, exist_ok=True)
random.seed(11); np.random.seed(11)

def montar(W, H, F, base, quad, doc, curva=0.0):
    """Cola a folha (opcionalmente curvada: faixas com deslocamento) e a sombra dela."""
    c = coef([(0, 0), (doc.width, 0), (doc.width, doc.height), (0, doc.height)], quad)
    if curva:  # curva a folha: desloca colunas verticalmente como papel que não está plano
        a = np.array(doc); h, w = a.shape[:2]; o = np.full_like(a, 0); m = np.zeros((h, w), np.uint8)
        for x in range(w):
            d = int(curva * h * math.sin(math.pi * x / w))
            if d >= 0: o[d:, x] = a[:h - d, x]; m[d:, x] = 255
        doc = Image.fromarray(o); msk = Image.fromarray(m)
    else: msk = Image.new('L', doc.size, 255)
    folha = doc.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    masc = msk.transform((W, H), Image.PERSPECTIVE, c, Image.BICUBIC)
    sombra = masc.filter(ImageFilter.GaussianBlur(14)).point(lambda v: int(v * 0.35))
    base.paste((0, 0, 0), (9, 12), sombra.crop((0, 0, W - 9, H - 12)))
    base.paste(folha, (0, 0), masc)
    return base

def acabar(nome, img, quad, W, H, luz=1.0, ruido=8, borrar=0.6, tremida=0, amarela=False, reflexo=None):
    a = np.array(img).astype(np.float32); yy, xx = np.mgrid[0:H, 0:W]
    grad = 0.75 + 0.25 * (xx / W * 0.5 + yy / H * 0.5)
    vin = 1 - 0.35 * (((xx - W / 2) / W) ** 2 + ((yy - H / 2) / H) ** 2) * 2
    a *= (grad * vin * luz)[..., None]
    if amarela: a *= np.array([1.0, 0.9, 0.7])
    if reflexo:
        rx, ry, rr = reflexo; a += (120 * np.exp(-(((xx - rx) ** 2 + (yy - ry) ** 2) / (2 * rr ** 2))))[..., None]
    a += np.random.normal(0, ruido, a.shape)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if tremida:  # tremida: média de cópias deslocadas
        acc = np.zeros_like(np.array(im), np.float32)
        for k in range(tremida): acc += np.array(im.transform(im.size, Image.AFFINE, (1, 0, k * 0.8, 0, 1, k * 0.5)), np.float32)
        im = Image.fromarray((acc / tremida).astype(np.uint8))
    im = im.filter(ImageFilter.GaussianBlur(borrar))
    im.save(f'{OUT}/{nome}.jpg', quality=80, optimize=True)
    return {'arquivo': f'{nome}.jpg', 'cantos': [[round(x / W, 4), round(y / H, 4)] for x, y in quad]}

def bagunca(f, W, H):
    d = ImageDraw.Draw(f)
    d.rounded_rectangle([W * 0.62, H * 0.02, W * 1.1, H * 0.2], 30, fill=(30, 30, 34))           # teclado
    for i in range(12): d.rectangle([W * 0.64 + i * 34, H * 0.04, W * 0.64 + i * 34 + 26, H * 0.07], fill=(70, 70, 76))
    d.ellipse([-W * 0.08, H * 0.7, W * 0.22, H * 0.9], fill=(200, 70, 50)); d.ellipse([W * 0.0, H * 0.74, W * 0.14, H * 0.86], fill=(60, 30, 20))  # caneca
    d.rounded_rectangle([W * 0.8, H * 0.6, W * 0.98, H * 0.92], 24, fill=(15, 15, 18))           # celular
    d.rectangle([W * 0.05, H * 0.04, W * 0.25, H * 0.16], fill=(250, 220, 80))                    # post-it
    d.line([(W * 0.3, H * 0.95), (W * 0.7, H * 0.88)], fill=(20, 60, 160), width=14)             # caneta
    return f

cenas = []
def nova(nome, W, H, F, tipo, quad_args, doc, extra=None, curva=0.0, **fim):
    g['W'], g['H'], g['F'] = W, H, F
    base = fundo(tipo) if tipo in ('madeira', 'clara', 'branca', 'xadrez', 'piso', 'escura') else Image.new('RGB', (W, H), tipo)
    if base.size != (W, H): base = base.resize((W, H))
    if extra: base = extra(base, W, H)
    q = projeta(*quad_args[0], **quad_args[1])
    img = montar(W, H, F, base, q, doc, curva)
    if 'depois' in fim: img = fim.pop('depois')(img, W, H, q)
    cenas.append(acabar(nome, img, q, W, H, **fim))

P = (1200, 1600, 1400)
nova('perspectiva-forte', *P, 'madeira', ((0.85, 0.1, 0.05), {'dist': 470}), documento())
nova('mesa-bagunçada', *P, (120, 112, 104), ((0.45, -0.1, 0.12), {'dist': 600}), documento(), extra=bagunca)
def outra(f, W, H):  # outra folha branca embaixo, saindo para o lado
    p = Image.new('RGB', (700, 1000), (240, 240, 236)); d = ImageDraw.Draw(p)
    for i in range(18): d.line([(60, 80 + i * 48), (600, 80 + i * 48)], fill=(150, 150, 160), width=3)
    f.paste(p.rotate(-14, expand=True, fillcolor=(0, 0, 0)), (int(W * 0.35), int(H * 0.25)), p.rotate(-14, expand=True).convert('L').point(lambda v: 255 if v > 0 else 0))
    return f
nova('outra-folha', *P, 'madeira', ((0.4, 0.05, -0.1), {'dist': 640, 'dx': -150}), documento(), extra=outra)
def dedo(img, W, H, q):
    d = ImageDraw.Draw(img); x, y = q[3]
    d.ellipse([x - 70, y - 60, x + 80, y + 260], fill=(205, 150, 120)); d.ellipse([x - 30, y - 50, x + 40, y + 10], fill=(225, 185, 165))
    x, y = q[2]; d.ellipse([x - 90, y - 50, x + 60, y + 280], fill=(200, 145, 115))
    return img
nova('dedos-segurando', *P, (60, 62, 70), ((0.25, 0.05, 0.03), {'dist': 500}), documento(), depois=dedo)
nova('folha-curvada', *P, 'madeira', ((0.4, 0.0, 0.06), {'dist': 560}), documento(), curva=0.025)
nova('pouca-luz', *P, 'clara', ((0.45, 0.12, -0.08), {}), documento(), luz=0.45, ruido=16, amarela=True)
nova('tremida', *P, 'madeira', ((0.4, -0.1, 0.1), {}), documento(), tremida=9, borrar=1.2)
nova('reflexo', *P, 'escura', ((0.35, 0.08, -0.05), {'dist': 540}), documento(), reflexo=(600, 650, 160))
nova('branco-no-branco', *P, (232, 230, 226), ((0.42, 0.1, 0.1), {'dist': 560}), documento(cor=(244, 243, 240)), ruido=7)
nova('folha-deitada', 1600, 1200, 1300, 'madeira', ((0.4, 0.1, math.pi / 2 + 0.06), {'dist': 520}), documento())
nova('cartao', *P, 'escura', ((0.3, 0.1, 0.15), {'meia_w': 43, 'meia_h': 27, 'dist': 260}), documento(860, 540, cor=(210, 225, 240)))
def caderno(f, W, H):
    d = ImageDraw.Draw(f); d.rectangle([0, 0, W, H], fill=(250, 250, 248))
    for y in range(40, H, 46): d.line([(0, y), (W, y)], fill=(150, 180, 220), width=2)
    d.line([(120, 0), (120, H)], fill=(220, 120, 120), width=3)
    return f
nova('sobre-caderno', *P, (200, 200, 200), ((0.35, -0.05, 0.2), {'dist': 640}), documento(cor=(236, 232, 222)), extra=caderno)
json.dump(cenas, open(f'{OUT}/cenas.json', 'w'), indent=1, ensure_ascii=False)
print(len(cenas), 'cenas')
