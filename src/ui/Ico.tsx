/**
 * Ícones de interface — Lucide, o mesmo traço do Fluxo.
 * Ferramenta: ícone na cor dela em círculo tingido (padrão) ou o emoji (Ajustes › Ícones).
 */
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, Crop, Download, Expand, Eye, EyeOff, File, FilePlus2, Files,
  FileText, GripVertical, ImagePlus, LayoutGrid, LoaderCircle, Lock, LockOpen, Moon, PenLine, Plus, RotateCw, ScanLine, Settings, Share,
  ShieldCheck, Shrink, Camera, Smile, SquareCheck, Stamp, Star, Sun, SunMoon, Trash2, Undo2, WandSparkles, X, Shapes, Images, type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { icones } from '../lib/prefs';
import { ferramenta, type IdFerramenta } from '../lib/nucleo';

export const ICONES = {
  images: ScanLine, unlock: LockOpen, merge: Files, organize: LayoutGrid, watermark: Stamp, protect: Lock, compress: Shrink, word: FileText,
  mais: Plus, ajustes: Settings, ferramentas: LayoutGrid, voltar: ChevronLeft, avancar: ChevronRight, fechar: X, ok: Check,
  girar: RotateCw, apagar: Trash2, compartilhar: Share, baixar: Download, privado: ShieldCheck, recortar: Crop, auto: WandSparkles,
  inteira: Expand, olho: Eye, olhoFechado: EyeOff, estrela: Star, alca: GripVertical, lapis: PenLine, todas: SquareCheck,
  subir: ArrowUp, descer: ArrowDown, antes: ArrowLeft, depois: ArrowRight, arquivo: File, novoArquivo: FilePlus2, addFoto: ImagePlus,
  carregando: LoaderCircle, sol: Sun, lua: Moon, temaAuto: SunMoon, emoji: Smile, figuras: Shapes, padrao: Undo2, fotos: Images, camera: Camera,
} satisfies Record<string, LucideIcon>;
export type NomeIcone = keyof typeof ICONES;

/** Ícone de interface (por padrão com respiro à direita, antes de texto). */
export function Ico({ n, size = 18, className, style }: { n: NomeIcone; size?: number; className?: string; style?: CSSProperties }) {
  const C = ICONES[n];
  return <C size={size} strokeWidth={2} className={`ic-l${className ? ` ${className}` : ''}`} style={style} aria-hidden />;
}

/** Figura da ferramenta: círculo tingido com o ícone na cor dela (ou o emoji). */
export function FerramentaIco({ id, grande }: { id: IdFerramenta; grande?: boolean }) {
  const estilo = icones.use();
  const f = ferramenta(id);
  const cls = `ico cat${grande ? ' g' : ''}`;
  if (estilo === 'emoji') return <span className={`${cls} emo-t`} style={{ ['--c' as string]: f.cor }} aria-hidden><span className="emo">{f.emoji}</span></span>;
  const C = ICONES[id];
  return <span className={cls} style={{ ['--c' as string]: f.cor }} aria-hidden><C size={grande ? 24 : 19} strokeWidth={2} /></span>;
}
