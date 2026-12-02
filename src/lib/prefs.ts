/**
 * Preferências deste aparelho (localStorage): aparência, estilo dos ícones e a tela inicial.
 * As chaves são as mesmas da v5 (pdf.*): quem atualiza não perde o que já tinha escolhido.
 */
import { useSyncExternalStore } from 'react';
import { inicio, type PrefInicio } from './nucleo';

const ler = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravar = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };

/** Valor guardado + quem precisa saber quando muda (telas re-renderizam sozinhas). */
function preferencia<T extends string>(chave: string, padrao: T, validos: readonly T[]) {
  const subs = new Set<() => void>();
  let atual: T = (validos as readonly string[]).includes(ler(chave) ?? '') ? (ler(chave) as T) : padrao;
  const get = () => atual;
  const set = (v: T) => { atual = v; gravar(chave, v); subs.forEach((f) => f()); };
  const assinar = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
  const use = () => useSyncExternalStore(assinar, get, get);
  return { get, set, use, assinar };
}

/* ---------- aparência ---------- */
export type Tema = 'auto' | 'claro' | 'escuro';
export const tema = preferencia<Tema>('pdf.tema', 'auto', ['auto', 'claro', 'escuro']);
const mq = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: light)') : null;
export function aplicarTema() {
  const t = tema.get(), claro = t === 'claro' || (t === 'auto' && !!mq?.matches);
  document.documentElement.dataset.theme = claro ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', claro ? '#F4F6FB' : '#07080D');
}
tema.assinar(aplicarTema);
mq?.addEventListener('change', () => tema.get() === 'auto' && aplicarTema());

export type EstiloIco = 'pro' | 'emoji';
export const icones = preferencia<EstiloIco>('pdf.icones', 'pro', ['pro', 'emoji']);

/* ---------- tela inicial (Editar início) ---------- */
const CHAVE_INICIO = 'pdf.inicio';
const subsInicio = new Set<() => void>();
let inicioAtual = lerInicio();
function lerInicio() { try { return inicio(JSON.parse(ler(CHAVE_INICIO) ?? 'null')); } catch { return inicio(null); } }
export const getInicio = () => inicioAtual;
export function salvarInicio(s: PrefInicio) {
  gravar(CHAVE_INICIO, JSON.stringify({ ordem: s.ordem, destaque: s.destaque, oculto: s.oculto }));
  inicioAtual = lerInicio(); subsInicio.forEach((f) => f());
}
export function inicioPadrao() { gravar(CHAVE_INICIO, null); inicioAtual = lerInicio(); subsInicio.forEach((f) => f()); }
const assinarInicio = (f: () => void) => { subsInicio.add(f); return () => { subsInicio.delete(f); }; };
export const useInicio = () => useSyncExternalStore(assinarInicio, getInicio, getInicio);
