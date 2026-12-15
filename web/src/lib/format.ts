export const TZ = 'America/Sao_Paulo';
export const NI = 'Não informado';

export const POS_LABEL: Record<string, string> = { GOL: 'Goleiro', ZAG: 'Zagueiro', LAT: 'Lateral', MEI: 'Meio-campista', ATA: 'Atacante' };
export const POS_SHORT: Record<string, string> = { GOL: 'GOL', ZAG: 'ZAG', LAT: 'LAT', MEI: 'MEI', ATA: 'ATA' };
export const POS_COLOR: Record<string, string> = { GOL: 'bg-amber-400/15 text-amber-300', ZAG: 'bg-sky/15 text-sky', LAT: 'bg-cyan-400/15 text-cyan-300', MEI: 'bg-flood/15 text-flood', ATA: 'bg-coral/15 text-coral' };
export const STATUS_LABEL: Record<string, string> = { ativo: 'Ativo', lesionado: 'Lesionado', suspenso: 'Suspenso', indisponivel: 'Indisponível', nao_informado: NI };
export const STATUS_COLOR: Record<string, string> = { ativo: 'bg-emerald-400/15 text-emerald-300', lesionado: 'bg-coral/15 text-coral', suspenso: 'bg-amber-400/15 text-amber-300', indisponivel: 'bg-white/10 text-mute', nao_informado: 'bg-white/5 text-mute' };
export const MATCH_STATUS: Record<string, string> = { agendado: 'Agendado', ao_vivo: 'Ao vivo', encerrado: 'Encerrado', adiado: 'Adiado', cancelado: 'Cancelado' };
export const LEAGUE_FLAG: Record<string, string> = { PL: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', PD: '🇪🇸', SA: '🇮🇹', BL1: '🇩🇪', FL1: '🇫🇷' };
export const LEAGUE_NAME: Record<string, string> = { PL: 'Premier League', PD: 'La Liga', SA: 'Serie A', BL1: 'Bundesliga', FL1: 'Ligue 1' };
/** Ligas em jogo desde a rodada 16 (Bundesliga e Ligue 1 ficam só no histórico). */
export const ACTIVE_LEAGUE_NAME: Record<string, string> = { PL: 'Premier League', PD: 'La Liga', SA: 'Serie A' };

export const cr = (n?: number | null) => (n == null ? NI : `${n.toFixed(1)} CR`);
export const pts = (n?: number | null) => (n == null ? '—' : (Math.round(n * 10) / 10).toLocaleString('pt-BR'));
export const dt = (d?: string | Date | null, o: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) =>
  d ? new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...o }).format(new Date(d)) : NI;
export const dayLabel = (d: string | Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long' }).format(new Date(d));
export const time = (d: string | Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(d));
export const age = (birth?: string | null) => {
  if (!birth) return null;
  const b = new Date(birth);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
};
export const money = (v?: number | null, cur?: string | null) =>
  v == null ? NI : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: cur && cur.length === 3 ? cur : 'EUR', maximumFractionDigits: 0 }).format(v);
export const or = (v: unknown) => (v === null || v === undefined || v === '' ? NI : String(v));
