import { z } from 'zod';

// La CSP (docs/06 §8.5) prohíbe eval y Zod lo prueba al crear cada esquema. Por eso este módulo
// se importa en main.tsx antes que cualquiera que defina esquemas.
z.config({ jitless: true });
