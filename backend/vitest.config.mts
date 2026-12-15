import { defineConfig } from "vitest/config";
import swc from "unplugin-swc";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vitejs.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      src: path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["**/*.e2e-spec.ts", "**/*.spec.ts"],
    exclude: ["**/node_modules/**"],
    globals: true,
    environment: "node",
    // The app won't start without these. Tests never contact this issuer.
    env: {
      KEYCLOAK_ISSUER: "https://sso.example.test/auth/realms/standard",
      KEYCLOAK_CLIENT_ID: "chosen-test",
      APIGW_ISSUER: "https://sso.example.test/auth/realms/apigw",
      APIGW_AUDIENCE: "ap-gw-test-default-test",
      CSTAR_API_URL: "https://cstar.example.test",
      // Test-only keys, never used anywhere else.
      PII_ENCRYPTION_KEYS: "1:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=",
      PII_HASH_KEY: "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI=",
      LINK_SIGNING_KEYS: "1:AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM=",
      PUBLIC_BASE_URL: "https://chosen.example.test",
      PUBLIC_API_URL: "https://chosen.api.example.test/api",
      NOTIFY_WEBHOOK_SECRET: "test-only-webhook-secret-never-used-anywhere-else",
    },
    coverage: {
      provider: "v8",
      reporter: ["lcov", "text-summary", "text", "json", "html"],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/coverage/**',
        '**/*.config.*',
        '**/*.spec.ts',
        '**/*.e2e-spec.ts',
      ],
    },
  },
  plugins: [swc.vite()],
});
