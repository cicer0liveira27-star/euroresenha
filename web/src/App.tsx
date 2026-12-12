import type React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { Loading } from './components/ui';
import AuthPage from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Mercado from './pages/Mercado';
import MeuTime from './pages/MeuTime';
import Calendario from './pages/Calendario';
import Rodadas from './pages/Rodadas';
import Ligas, { LigaDetalhe } from './pages/Ligas';
import Rankings from './pages/Rankings';
import Perfil from './pages/Perfil';
import Admin from './pages/Admin';
import Jogador from './pages/Jogador';
import Times, { TimeView } from './pages/Times';

function Private({ children, admin }: { children: React.ReactElement; admin?: boolean }) {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to="/entrar" replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/entrar" element={<AuthPage />} />
      <Route element={<Private><Layout /></Private>}>
        <Route index element={<Navigate to="/meu-time" replace />} />
        <Route path="inicio" element={<Dashboard />} />
        <Route path="times" element={<Times />} />
        <Route path="time/:id" element={<TimeView />} />
        <Route path="mercado" element={<Mercado />} />
        <Route path="meu-time" element={<MeuTime />} />
        <Route path="calendario" element={<Calendario />} />
        <Route path="rodadas" element={<Rodadas />} />
        <Route path="ligas" element={<Ligas />} />
        <Route path="ligas/:id" element={<LigaDetalhe />} />
        <Route path="rankings" element={<Rankings />} />
        <Route path="perfil" element={<Perfil />} />
        <Route path="jogador/:id" element={<Jogador />} />
        <Route path="admin" element={<Private admin><Admin /></Private>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
