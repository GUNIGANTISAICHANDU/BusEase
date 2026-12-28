import "dotenv/config";
import { buildApp } from "./app.js";

const app = await buildApp();
await app.listen({
  port: Number(process.env.API_PORT ?? 4000),
  host: process.env.API_HOST ?? "127.0.0.1",
});
