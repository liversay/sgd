import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { menu } from './entorno.js';

/**
 * Revisión automática de accesibilidad (docs/13 fase 6, docs/10 §7): axe con las reglas WCAG 2.1
 * A y AA. Falla con cualquier problema de impacto grave o crítico y lo describe en el mensaje.
 */
export async function sinFallasGraves(page: Page, donde: string) {
  // A mitad de la animación de entrada la opacidad baja y axe vería un contraste que no es real.
  // Los indicadores de carga giran sin fin: solo se espera a las animaciones que terminan.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const graves = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const resumen = graves.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help} → ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(' '))
        .join(', ')}`,
  );
  expect(resumen, `Accesibilidad en ${donde}`).toEqual([]);
}

/** Recorre cada sección del menú con la sesión ya abierta y la revisa con axe. */
export async function revisarAccesibilidad(page: Page) {
  await page.goto('/#/inicio');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await sinFallasGraves(page, 'Inicio');
  const secciones = await menu(page).getByRole('link').allTextContents();
  for (const nombre of secciones.map((s) => s.trim()).filter((s) => s && s !== 'Inicio')) {
    await menu(page).getByRole('link', { name: nombre, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Cargando la sección…')).toHaveCount(0);
    await sinFallasGraves(page, nombre);
  }
}
