import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendUrl = (env.VITE_BACKEND_URL || "http://localhost:5000").trim().replace(/\/+$/, "");
  const backendPort = (() => {
    try {
      return Number(new URL(backendUrl).port) || 5000;
    } catch {
      return 5000;
    }
  })();

  const proxyAgent = new http.Agent({ keepAlive: false });

  const attachProxyErrorHandler = (proxy) => {
    proxy.on("error", (_err, _req, res) => {
      if (res && !res.headersSent) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            code: "BACKEND_OFFLINE",
            error:
              "Backend server on http://localhost:" +
              backendPort +
              " is not running. Start it with 'npm run dev' inside the server folder.",
          })
        );
      }
    });
  };

  const proxyConfig = {
    "/api": {
      target: backendUrl,
      changeOrigin: true,
      agent: proxyAgent,
      timeout: 30000,
      proxyTimeout: 30000,
      configure: attachProxyErrorHandler,
    },
    "/uploads": {
      target: backendUrl,
      changeOrigin: true,
      agent: proxyAgent,
      timeout: 30000,
      proxyTimeout: 30000,
      configure: attachProxyErrorHandler,
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "."),
      },
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: proxyConfig,
      watch: {
        ignored: [
          "**/server/**",
          "**/data/**",
          "**/uploads/**",
          "**/*.log",
          "**/*.tmp",
          "**/.git/**",
        ],
      },
    },
    preview: {
      host: true,
      port: 4173,
      strictPort: true,
      proxy: proxyConfig,
    },
  };
});
