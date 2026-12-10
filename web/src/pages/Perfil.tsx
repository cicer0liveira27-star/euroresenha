import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi, useToast } from '../lib/hooks';
import { dt } from '../lib/format';
import { Section, Toast } from '../components/ui';
import { CrestEditor } from './MeuTime';
import { KitEditor } from '../components/KitEditor';
import { DEFAULT_KIT } from '../lib/kit';

export default function Perfil() {
  const { user, refresh } = useAuth();
  const { data: me } = useApi('/auth/me');
  const { data: mine, reload } = useApi('/team');
  const toast = useToast();
  const [name, setName] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', password: '' });
  const [team, setTeam] = useState<any>(null);
  useEffect(() => { if (user) setName(user.name); }, [user]);
  useEffect(() => { if (mine?.team) setTeam({ name: mine.team.name, crest: mine.team.crest, kit: { ...DEFAULT_KIT, ...(mine.team.kit ?? {}) } }); }, [mine]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); refresh(); reload(); } catch (e) { toast.err((e as Error).message); } };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title="Meu perfil" kicker={me ? `Desde ${dt(me.createdAt, { month: 'long', year: 'numeric' })}` : ''}>
        <div className="card space-y-3 p-4">
          <div><label className="label">Nome</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="label">E-mail</label><input className="input" value={me?.email ?? ''} disabled /></div>
          <button className="btn-primary" onClick={() => run(() => api('/auth/me', { method: 'PATCH', body: { name } }), 'Perfil atualizado.')}>Salvar</button>
        </div>
        <div className="card mt-4 space-y-3 p-4">
          <div className="h-display text-lg">Trocar senha</div>
          <input type="password" className="input" placeholder="Senha atual" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <input type="password" className="input" placeholder="Nova senha (mín. 8)" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} />
          <button className="btn-ghost" disabled={pw.password.length < 8} onClick={() => run(() => api('/auth/me', { method: 'PATCH', body: pw }).then(() => setPw({ currentPassword: '', password: '' })), 'Senha alterada.')}>Alterar senha</button>
        </div>
      </Section>
      {team && (
        <div className="lg:col-span-2">
          <Section title="Meu time" kicker="Nome, escudo, uniforme e patrocínio">
            <div className="card space-y-5 p-4 md:p-5">
              <div className="grid gap-4 md:grid-cols-[1fr_auto]">
                <div><label className="label">Nome do time</label><input className="input" value={team.name} onChange={(e) => setTeam({ ...team, name: e.target.value })} /></div>
              </div>
              <div><div className="label">Escudo</div><CrestEditor value={team.crest} onChange={(crest) => setTeam({ ...team, crest })} /></div>
              <div className="border-t border-white/6 pt-5"><KitEditor value={team.kit} onChange={(kit) => setTeam({ ...team, kit })} badge={team.crest?.initials} /></div>
              <button className="btn-primary w-full sm:w-auto" onClick={() => run(() => api('/team', { method: 'PATCH', body: team }), 'Time atualizado.')}>Salvar time</button>
            </div>
          </Section>
        </div>
      )}
      <Toast msg={toast.msg} />
    </div>
  );
}
