import { defineConfig } from "@neon/config/v1";

// Project japan-2027 (wild-wind-80045301), branch main.
// Secrets come from api/.env (gitignored): neon deploy --env .env
export default defineConfig({
  functions: {
    votes: {
      name: "japan 2027 votes",
      source: "src/index.ts",
      env: {
        TRIP_PASSCODE: { value: process.env.TRIP_PASSCODE, required: true },
        ALLOWED_NAMES: { value: process.env.ALLOWED_NAMES, required: true },
      },
    },
  },
});
