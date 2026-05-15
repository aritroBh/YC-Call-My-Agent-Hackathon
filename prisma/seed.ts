import { loadEnvConfig } from "@next/env";
import { seedDemoCase } from "../lib/demo";
import { db } from "../lib/db";

loadEnvConfig(process.cwd());

seedDemoCase()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
