import { defineConfig } from 'vitest/config';

/** Avaliações AO VIVO do copiloto (copiloto-no-editor/5.4): fora do `npm test`. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['avaliacoes/**/*.avaliacao.ts'],
    testTimeout: 30 * 60_000,
  },
});
