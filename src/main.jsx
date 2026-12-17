import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import Home from './Home.jsx';
import App from './App.jsx';
import Personagem from './Personagem.jsx';
import './style.css';

// Roteador mínimo (sem dependências): veja nav.js
// /        -> Home (personagem ao centro + anéis circulares + partículas + header/controles)
// /step1   -> App (versão original com as linhas de ponta a ponta)
// /step2   -> Personagem (versão isolada de teste da personagem)

function Router() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  const clean = path.replace(/\/$/, '');
  if (clean === '/step1') return <App />;
  if (clean === '/step2' || clean === '/personagem') return <Personagem />;
  return <Home />;
}

createRoot(document.getElementById('root')).render(<Router />);
