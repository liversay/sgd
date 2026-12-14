import './lib/zod-sin-eval';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { crearClienteConsultas } from './lib/cliente-consultas';
import './index.css';

const raiz = document.getElementById('root');
if (!raiz) throw new Error('Falta el elemento #root en index.html');
const cliente = crearClienteConsultas();

createRoot(raiz).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
