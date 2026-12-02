/**
 * Estado da interface (nada aqui é salvo): qual tela está aberta, janelas, avisos, o diálogo de senha
 * e o visualizador do arquivo pronto. As telas usam o endereço (#unlock, #settings…), então voltar
 * pelo gesto do iPhone ou pelo botão do navegador funciona igual.
 */
import type { ReactNode } from 'react';
import { create } from 'zustand';
import { ehFerramenta, type IdFerramenta } from './lib/nucleo';

export type Aba = 'home' | 'settings';
export type Rota = Aba | 'edit' | IdFerramenta;
export const ehAba = (r: Rota): r is Aba => r === 'home' || r === 'settings';
const lerRota = (): Rota => { const h = location.hash.slice(1); return h === 'settings' || h === 'edit' || ehFerramenta(h) ? h : 'home'; };

export interface Toast { id: number; msg: string }
interface UIStore {
  rota: Rota;
  /** a rota de antes (para saber se a troca é ida ou volta) */
  anterior: Rota | null;
  sheet: { key: number; node: ReactNode } | null;
  openSheet: (node: ReactNode) => void;
  closeSheet: () => void;
  toasts: Toast[];
  toast: (msg: string) => void;
  dismissToast: (id: number) => void;
  /** arquivos escolhidos no + (ou no início) para uma ferramenta abrir assim que aparecer */
  pedido: { id: IdFerramenta; files: File[]; n: number } | null;
  /** diálogo "Este PDF tem senha" */
  senha: { nome: string; errada: boolean; responder: (v: string | null) => void } | null;
  /** visualizador do arquivo pronto */
  ver: { nome: string; bytes: Uint8Array } | null;
}

let seq = 0;
export const useUI = create<UIStore>((set, get) => ({
  rota: lerRota(),
  anterior: null,
  sheet: null,
  openSheet: (node) => set({ sheet: { key: ++seq, node } }),
  closeSheet: () => set({ sheet: null }),
  toasts: [],
  toast: (msg) => {
    const id = ++seq;
    set({ toasts: [{ id, msg }] });
    setTimeout(() => get().dismissToast(id), 3400);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  pedido: null,
  senha: null,
  ver: null,
}));

/* ---------- navegação ---------- */
let navegou = false; // abriu alguma tela por dentro do app (aí "voltar" é o voltar do histórico)
addEventListener('hashchange', () => useUI.setState((s) => ({ anterior: s.rota, rota: lerRota() })));
export function ir(r: Rota) {
  if (r === useUI.getState().rota) return;
  if (r === 'home') { voltarAoInicio(); return; }
  navegou = true; location.hash = r;
}
export function voltar() {
  if (navegou && history.length > 1) history.back();
  else voltarAoInicio();
}
function voltarAoInicio() {
  history.replaceState(null, '', location.pathname + location.search);
  useUI.setState((s) => ({ anterior: s.rota, rota: 'home' }));
}
/** Abre a ferramenta já com os arquivos escolhidos. */
export function irCom(id: IdFerramenta, files: File[]) {
  useUI.setState({ pedido: { id, files, n: ++seq } });
  ir(id);
}

export const openSheet = (n: ReactNode) => useUI.getState().openSheet(n);
export const closeSheet = () => useUI.getState().closeSheet();
export const toast = (m: string) => useUI.getState().toast(m);
export const abrirVisualizador = (nome: string, bytes: Uint8Array) => useUI.setState({ ver: { nome, bytes } });

/** Pede a senha do PDF; null = cancelou. */
export const pedirSenha = (nome: string, errada: boolean) =>
  new Promise<string | null>((responder) => useUI.setState({ senha: { nome, errada, responder: (v) => { useUI.setState({ senha: null }); responder(v); } } }));
