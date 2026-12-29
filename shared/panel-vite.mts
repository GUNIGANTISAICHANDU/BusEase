import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The API allows localhost origins and sets its session cookie on localhost.
const localhostRedirect: Plugin = {
  name: "busease-panel-localhost",
  configureServer({ config, middlewares }) {
    const api = config.env.VITE_API_URL;
    if (api !== undefined && api !== "http://localhost:4000") return;

    const { port } = config.server;
    middlewares.use((req, res, next) => {
      if (
        req.headers.host !== `127.0.0.1:${port}` ||
        (req.method !== "GET" && req.method !== "HEAD") ||
        !req.url?.startsWith("/")
      ) {
        return next();
      }
      res.writeHead(307, { Location: `http://localhost:${port}${req.url}` });
      res.end();
    });
  },
};

export function panelConfig(port: number) {
  return defineConfig({
    plugins: [react(), tailwindcss(), localhostRedirect],
    server: { port, strictPort: true },
  });
}
