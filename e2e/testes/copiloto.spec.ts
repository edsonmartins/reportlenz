import { expect, test } from '@playwright/test';
import { abrirModelo, entrarComo } from '../apoio/sessao';

/**
 * Copiloto no editor (ADR-029; copiloto-no-editor/5.3), de ponta a ponta:
 * navegador → nginx → render-service (laço SSE, cerca, anti-Pull) → provedor
 * de IA SIMULADO (deploy/ia-simulada, profile e2e), com login real. Nenhum
 * provedor real é chamado: o roteiro do simulado é determinístico.
 */
test.describe('copiloto', () => {
  test('pedido aplica a ferramenta no canvas, e "Desfazer o turno" volta ao estado anterior', async ({ page }) => {
    await entrarComo(page, 'designer');
    await abrirModelo(page, 'fatura');
    const titulo = page.getByTestId('banda-title');
    const antes = await titulo.locator('[data-testid^="el-"]').count();

    await page.getByRole('button', { name: '💬 Copiloto' }).click();
    const painel = page.getByTestId('painel-do-copiloto');
    await painel.getByLabel('Mensagem ao copiloto').fill('põe um título em negrito');
    const [pedido] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith('/assist/conversa') && r.method() === 'POST'),
      painel.getByRole('button', { name: 'Enviar' }).click(),
    ]);
    expect(pedido.headers()['authorization']).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
    // Duas iterações: a ferramenta (executada no navegador) e a resposta final.
    await expect(painel.getByText('Pronto: inseri o título.')).toBeVisible();
    await expect(painel.getByTestId('copiloto-acao')).toContainText('✓ Inseriu elemento · title');
    await expect(titulo.getByText('TÍTULO E2E')).toBeVisible();
    await expect(titulo.locator('[data-testid^="el-"]')).toHaveCount(antes + 1);
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/copiloto.png` });

    await painel.getByRole('button', { name: 'Desfazer o turno' }).click();
    await expect(titulo.getByText('TÍTULO E2E')).toHaveCount(0);
    await expect(titulo.locator('[data-testid^="el-"]')).toHaveCount(antes);
  });

  test('Pull embutido pela IA é recusado no servidor e nada é aplicado', async ({ page }) => {
    await entrarComo(page, 'designer');
    await abrirModelo(page, 'fatura');
    const detalhe = page.getByTestId('banda-detail[0]');
    const antes = await detalhe.locator('[data-testid^="el-"]').count();

    await page.getByRole('button', { name: '💬 Copiloto' }).click();
    const painel = page.getByTestId('painel-do-copiloto');
    await painel.getByLabel('Mensagem ao copiloto').fill('lista os clientes direto do banco');
    await painel.getByRole('button', { name: 'Enviar' }).click();

    await expect(painel.getByTestId('copiloto-aviso')).toContainText('consulta (Pull)');
    await expect(detalhe.locator('[data-testid^="el-"]')).toHaveCount(antes);
    await expect(painel.getByTestId('copiloto-revisao')).toHaveCount(0);
  });
});
