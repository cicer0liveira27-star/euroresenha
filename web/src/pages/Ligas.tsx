import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApi, useToast } from '../lib/hooks';
import { Empty, ErrorBox, Loading, Section, Toast } from '../components/ui';
import { StandingsTable } from './Rankings';

export default function Ligas() {
  const { data, loading, reload } = useApi('/leagues');
  const toast = useToast();
  const [form, setForm] = useState({ name: '', type: 'privada', description: '' });
  const [code, setCode] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); reload(); } catch (e) { toast.err((e as Error).message); } };
  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Criar liga" kicker="Pública ou por convite">
          <div className="card space-y-3 p-4">
            <div><label className="label">Nome</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="label">Tipo</label><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="privada">Privada (convite)</option><option value="publica">Pública</option></select></div>
            <div><label className="label">Descrição</label><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <button className="btn-primary" disabled={form.name.trim().length < 3} onClick={() => run(() => api('/leagues', { method: 'POST', body: form }), 'Liga criada!')}>Criar</button>
          </div>
        </Section>
        <Section title="Entrar com convite" kicker="Código de 8 caracteres">
          <div className="card flex gap-2 p-4">
            <input className="input uppercase" placeholder="EX.: 1A2B3C4D" value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="btn-primary" disabled={code.length < 4} onClick={() => run(() => api('/leagues/join', { method: 'POST', body: { code } }), 'Você entrou na liga!')}>Entrar</button>
          </div>
        </Section>
      </div>
      {loading ? <Loading /> : (
        <>
          <Section title="Minhas ligas">
            {!data?.mine?.length ? <Empty title="Você ainda não está em nenhuma liga" /> : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{data.mine.map((l: any) => (
                <Link key={l._id} to={`/ligas/${l._id}`} className="card p-4 hover:border-flood/40">
                  <div className="flex items-center justify-between"><div className="h-display text-xl">{l.name}</div><span className="chip bg-white/5 text-mute">{l.type}</span></div>
                  <div className="mt-1 text-xs text-mute">{l.membersCount} participante(s){l.inviteCode && ` · convite ${l.inviteCode}`}</div>
                </Link>
              ))}</div>
            )}
          </Section>
          <Section title="Ligas públicas">
            {!data?.public?.length ? <Empty title="Nenhuma liga pública disponível" /> : (
              <div className="card divide-y divide-white/6">{data.public.map((l: any) => (
                <div key={l._id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div><div className="font-semibold">{l.name}</div><div className="text-xs text-mute">{l.membersCount} participante(s) {l.description && `· ${l.description}`}</div></div>
                  <button className="btn-ghost" onClick={() => run(() => api(`/leagues/${l._id}/join`, { method: 'POST' }), 'Você entrou na liga!')}>Participar</button>
                </div>
              ))}</div>
            )}
          </Section>
        </>
      )}
      <Toast msg={toast.msg} />
    </div>
  );
}

export function LigaDetalhe() {
  const { id } = useParams();
  const [rodada, setRodada] = useState('');
  const { data, loading, error } = useApi(`/leagues/${id}`, { rodada });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <Section title={data.league.name} kicker={data.league.type === 'privada' ? `Liga privada${data.league.inviteCode ? ` · convite ${data.league.inviteCode}` : ''}` : 'Liga pública'}
      action={<select className="input w-40" value={rodada} onChange={(e) => setRodada(e.target.value)}><option value="">Classificação geral</option>{data.rodadas.map((r: number) => <option key={r} value={r}>Rodada {r}</option>)}</select>}>
      <StandingsTable rows={data.standings} byRodada={!!rodada} />
    </Section>
  );
}
