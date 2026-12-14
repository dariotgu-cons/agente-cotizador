import { defineConfig } from "vitest/config";

// T-7.7: en Windows, muchos workers agotan la memoria virtual
// ("Channel closed", ERR_DLOPEN_FAILED). Se limita a 2 workers
// (equivale a --maxWorkers=2) para que `pnpm test` sea estable.
export default defineConfig({
  test: {
    maxWorkers: 2,
    minWorkers: 1,
  },
});
