/** Abrir um PDF para trabalhar: pede a senha se precisar e devolve o arquivo sem criptografia. */
import { pedirSenha } from '../store';
import { contarPaginas, decryptPdf, encState, SenhaErrada } from './motores';

export interface PdfAberto { file: File; name: string; bytes: Uint8Array; pages: number; st: 'none' | 'owner' | 'user'; unlocked: boolean }

/** Pede a senha até acertar; null = cancelou. */
export async function desbloquear(nome: string, raw: Uint8Array) {
  let errada = false;
  for (;;) {
    const pw = await pedirSenha(nome, errada);
    if (pw === null) return null;
    try { return await decryptPdf(raw, pw); }
    catch (e) { if (e instanceof SenhaErrada) { errada = true; continue; } throw e; }
  }
}

export async function abrirParaEditar(file: File): Promise<PdfAberto | null> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const st = await encState(raw);
  let bytes: Uint8Array = raw, unlocked = false;
  if (st === 'owner') { bytes = (await decryptPdf(raw, '')).bytes; unlocked = true; }
  if (st === 'user') {
    const r = await desbloquear(file.name, raw);
    if (!r) return null;
    bytes = r.bytes; unlocked = true;
  }
  let pages = 0;
  try { pages = await contarPaginas(bytes); } catch { throw new Error('Este arquivo não parece ser um PDF válido.'); }
  return { file, name: file.name, bytes, pages, st, unlocked };
}

/** Mensagem que dá pra mostrar: erros nossos vão como estão; erros internos viram uma frase simples. */
export const mensagemDeErro = (e: unknown) => {
  const m = (e as Error)?.message;
  return m && !/^[A-Z][a-zA-Z]+Error/.test(m) && !/^[a-z]+ is not/.test(m) ? m : 'Algo deu errado com este arquivo.';
};
