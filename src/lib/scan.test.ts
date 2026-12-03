// @ts-nocheck — testes vindos da v5 (JavaScript); o motor testado (scan.ts) é tipado.
import { describe, expect, it } from 'vitest';
import * as Scan from './scan';

/* Imagem sintética W×H: fundo + folha (quadrilátero) com "linhas de texto" + ruído. */
function cena({ W = 320, H = 240, fundo = [70, 48, 30], papel = [244, 242, 236], quad, ruido = 12, luz = 0 }){
  const d = new Uint8ClampedArray(W * H * 4); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const P = quad && quad.map(([x, y]) => [x * W, y * H]);
  const dentro = (x, y) => { let s = 0; for (let i = 0; i < 4; i++){ const [ax, ay] = P[i], [bx, by] = P[(i + 1) % 4]; const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (c === 0) continue; if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; } return true; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
    const i = (y * W + x) * 4; let c = fundo;
    if (P && dentro(x + 0.5, y + 0.5)) c = (y % 9 < 2 && x % 23 < 15) ? [40, 40, 45] : papel;
    const k = 1 - luz * (x / W);
    for (let j = 0; j < 3; j++) d[i + j] = c[j] * k + rnd() * ruido;
    d[i + 3] = 255;
  }
  return { d, W, H };
}
const erroMax = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

describe('detecção do papel', () => {
  const casos = {
    'folha torta em perspectiva sobre mesa de madeira': { quad: [[0.26, 0.12], [0.74, 0.18], [0.78, 0.9], [0.21, 0.84]] },
    'folha sobre fundo cinza claro': { quad: [[0.19, 0.25], [0.69, 0.15], [0.81, 0.82], [0.26, 0.93]], fundo: [175, 175, 180] },
    'folha reta sobre fundo escuro': { quad: [[0.24, 0.05], [0.76, 0.05], [0.76, 0.95], [0.24, 0.95]], fundo: [35, 35, 40] },
    'folha girada ~40° com luz desigual': { quad: [[0.5, 0.06], [0.86, 0.5], [0.5, 0.94], [0.14, 0.5]], luz: 0.3 }
  };
  for (const [nome, c] of Object.entries(casos)) it(nome, () => {
    const { d, W, H } = cena(c);
    const q = Scan.detectRGBA(d, W, H);
    expect(q, 'deveria achar a folha').not.toBeNull();
    expect(erroMax(q, c.quad)).toBeLessThan(0.03); // inclui a margem de 0,6% para dentro
  });
  it('foto sem papel: não inventa recorte', () => {
    const { d, W, H } = cena({ fundo: [90, 140, 200] });
    expect(Scan.detectRGBA(d, W, H)).toBeNull();
  });
  it('folha ocupando a foto toda: deixa a foto inteira', () => {
    const { d, W, H } = cena({ quad: [[0, 0], [1, 0], [1, 1], [0, 1]] });
    expect(Scan.detectRGBA(d, W, H)).toBeNull();
  });
  it('recorte entra um pouco para dentro da folha (não pega a borda da mesa)', () => {
    const quad = [[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]], { d, W, H } = cena({ quad });
    const q = Scan.detectRGBA(d, W, H);
    expect(q[0][0]).toBeGreaterThan(0.2); expect(q[2][0]).toBeLessThan(0.8);
  });
});

describe('geometria', () => {
  it('ordena os cantos como TL, TR, BR, BL', () => {
    expect(Scan.order([[0.8, 0.9], [0.2, 0.1], [0.2, 0.9], [0.8, 0.1]])).toEqual([[0.2, 0.1], [0.8, 0.1], [0.8, 0.9], [0.2, 0.9]]);
  });
  it('girar 4 vezes volta ao início; foto inteira continua inteira', () => {
    const q = [[0.1, 0.2], [0.9, 0.15], [0.85, 0.8], [0.2, 0.9]];
    let r = q; for (let i = 0; i < 4; i++) r = Scan.rotCW(r);
    expect(erroMax(r, q)).toBeLessThan(1e-12);
    expect(Scan.isFull(Scan.rotCW(Scan.FULL()))).toBe(true);
    expect(Scan.rotCW(q)[0]).toEqual([1 - 0.9, 0.2]); // o BL vira o novo TL
  });
  it('homografia leva os cantos do quadrado para os cantos da folha', () => {
    const P = [[10, 20], [300, 5], [310, 230], [0, 200]], [a, b, c, d, e, f, g, h] = Scan.homography(P);
    const map = (u, v) => { const z = g * u + h * v + 1; return [(a * u + b * v + c) / z, (d * u + e * v + f) / z]; };
    expect(erroMax([map(0, 0), map(1, 0), map(1, 1), map(0, 1)], P)).toBeLessThan(1e-9);
  });
  it('tamanho de saída respeita o limite e a proporção', () => {
    expect(Scan.outSize([[0, 0], [1, 0], [1, 1], [0, 1]], 4000, 3000, 2400)).toEqual([2400, 1800]);
    expect(Scan.outSize([[0.25, 0], [0.75, 0], [0.75, 1], [0.25, 1]], 1000, 1000, 5000)).toEqual([500, 1000]);
  });
  it('folha perto de A4 sai exatamente A4; recibo e cartão ficam como são', () => {
    expect(Scan.formatoPadrao(0.68)).toBeCloseTo(210 / 297, 6);
    expect(Scan.formatoPadrao(1 / 0.73)).toBeCloseTo(297 / 210, 6);
    expect(Scan.formatoPadrao(0.77)).toBeCloseTo(8.5 / 11, 6);
    expect(Scan.formatoPadrao(0.35)).toBe(0.35);
    expect(Scan.formatoPadrao(1.58)).toBe(1.58);
    const [w, h] = Scan.outSize([[0.2, 0.1], [0.8, 0.1], [0.8, 0.95], [0.2, 0.95]], 1000, 1000, 3000);
    expect(w / h).toBeCloseTo(210 / 297, 2);
  });
  it('girar a saída troca o canto de partida; a orientação do texto se acha sozinha', () => {
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]] as Scan.Quad;
    expect(Scan.girarCantos(q, 90)).toEqual([[0, 1], [0, 0], [1, 0], [1, 1]]);
    expect(Scan.girarCantos(q, 360)).toEqual(q);
  });
});

describe('endireitar e realçar', () => {
  it('a página endireitada é só papel (sem mesa)', () => {
    const quad = [[0.26, 0.12], [0.74, 0.18], [0.78, 0.9], [0.21, 0.84]], { d, W, H } = cena({ quad, ruido: 0 });
    const ow = 120, oh = 160, o = new Uint8ClampedArray(ow * oh * 4);
    Scan.warpRGBA(d, W, H, quad, o, ow, oh, 'original');
    // cantos da saída (margem de 3 px) são papel ou texto, nunca a madeira
    for (const [x, y] of [[3, 3], [ow - 4, 3], [ow - 4, oh - 4], [3, oh - 4]]){ const i = (y * ow + x) * 4; expect(Math.abs(o[i] - o[i + 2]), `canto ${x},${y}`).toBeLessThan(25); }
  });
  it('Escaneado: fundo com sombra vira branco e o texto continua escuro', () => {
    const { d, W, H } = cena({ quad: [[0, 0], [1, 0], [1, 1], [0, 1]], luz: 0.45, ruido: 4 });
    const o = new Uint8ClampedArray(d); Scan.enhance(o, W, H, 'cor');
    const px = (x, y) => o[(y * W + x) * 4 + 1];
    expect(px(300, 5)).toBeGreaterThan(232);   // lado escuro da folha (y%9 >= 2: papel)
    expect(px(10, 5)).toBeGreaterThan(232);
    expect(px(Math.round(W * 0.1), 36)).toBeLessThan(110); // linha de texto (longe da borda: a faixa da borda é limpa)
  });
  it('P&B: tons de cinza (R = G = B)', () => {
    const { d, W, H } = cena({ quad: [[0, 0], [1, 0], [1, 1], [0, 1]] });
    const o = new Uint8ClampedArray(d); Scan.enhance(o, W, H, 'pb');
    for (let i = 0; i < o.length; i += 4 * 97){ expect(o[i]).toBe(o[i + 1]); expect(o[i + 1]).toBe(o[i + 2]); }
  });
});

describe('proporção real da folha (foto em perspectiva)', () => {
  /* Câmera de verdade: folha A4 (210×297) girada no espaço e projetada com distância focal f. */
  function projeta({ W = 1200, H = 900, f = 1000, rx = 0, ry = 0, rz = 0, dist = 600, larg = 210, alt = 297 }){
    const [cx, sx, cy, sy, cz, sz] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      let x = a * larg / 2, y = b * alt / 2, z = 0;
      [x, y] = [x * cz - y * sz, x * sz + y * cz];
      [y, z] = [y * cx - z * sx, y * sx + z * cx];
      [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      z += dist; return [(W / 2 + f * x / z) / W, (H / 2 + f * y / z) / H];
    });
  }
  const A4 = 210 / 297;
  it('de frente: A4 continua A4', () => expect(Scan.aspect(projeta({}), 1200, 900)).toBeCloseTo(A4, 2));
  for (const [nome, o] of Object.entries({ 'inclinada 40° (foto de cima, de lado)': { rx: 0.7 }, 'inclinada e girada': { rx: 0.6, ry: 0.25, rz: 0.3 }, 'bem de lado': { ry: 0.6, rx: 0.2 } })) {
    it(`${nome}: proporção certa (erro < 3%)`, () => {
      const q = projeta(o), r = Scan.aspect(q, 1200, 900);
      expect(Math.abs(r / A4 - 1)).toBeLessThan(0.03);
      const [w, h] = Scan.outSize(q, 1200, 900, 2400);
      expect(Math.abs(w / h / A4 - 1)).toBeLessThan(0.03);
    });
  }
  it('sem a correção, a média dos lados erraria bastante (o caso que motivou o método)', () => {
    const q = projeta({ rx: 0.7 }), P = q.map(([x, y]) => [x * 1200, y * 900]), L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const ingenua = Math.max(L(P[0], P[1]), L(P[3], P[2])) / Math.max(L(P[0], P[3]), L(P[1], P[2]));
    expect(Math.abs(ingenua / A4 - 1)).toBeGreaterThan(0.15);
  });
});
