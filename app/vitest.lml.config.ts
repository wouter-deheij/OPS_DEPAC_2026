import { defineConfig } from 'vitest/config'

// Toetsing natte depositie aan RIVM-regenwatermetingen; niet onderdeel van `npm test` (haalt gegevens op, duurt minuten)
export default defineConfig({
  test: { include: ['scripts/toetsing-lml/*.spec.ts'], environment: 'node', testTimeout: 1_800_000 },
})
