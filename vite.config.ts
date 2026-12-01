import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

function vitePluginStorageProxy(): Plugin {
  const decodePercentOnce = (value: string) => value.replace(/%[0-9a-fA-F]{2}/g, (match) => String.fromCharCode(parseInt(match.slice(1), 16)));
  const isAllowedStorageKey = (rawKey: string) => {
    if (!rawKey) return false;
    const forms = [rawKey, decodePercentOnce(rawKey), decodePercentOnce(decodePercentOnce(rawKey))];
    return forms.every((form) => {
      if (/[\x00-\x1f\x7f\\]/.test(form)) return false;
      const segments = form.replace(/^\/+/, "").split("/");
      return segments[0] === "public" && !segments.some((segment) => segment === "" || segment === "." || segment === "..");
    });
  };

  return {
    name: "manus-storage-proxy",
    configureServer(server: ViteDevServer) {
      server.middlewares.use("/manus-storage", async (req, res) => {
        const key = (req.url || "").split("?")[0].replace(/^\/+/, "");
        if (!isAllowedStorageKey(key)) {
          res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
          res.end("Not Found");
          return;
        }
        const forgeBaseUrl = (process.env.BUILT_IN_FORGE_API_URL || "").replace(/\/+$/, "");
        const forgeKey = process.env.BUILT_IN_FORGE_API_KEY;
        if (!forgeBaseUrl || !forgeKey) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Storage proxy not configured");
          return;
        }
        try {
          const forgeUrl = new URL("v1/storage/presign/get", `${forgeBaseUrl}/`);
          forgeUrl.searchParams.set("path", key);
          const forgeResponse = await fetch(forgeUrl, { headers: { Authorization: `Bearer ${forgeKey}` } });
          if (!forgeResponse.ok) {
            res.writeHead(502, { "Content-Type": "text/plain" });
            res.end("Storage backend error");
            return;
          }
          const payload = await forgeResponse.json() as { url?: string };
          if (!payload.url) {
            res.writeHead(502, { "Content-Type": "text/plain" });
            res.end("Empty signed URL");
            return;
          }
          res.writeHead(307, { Location: payload.url, "Cache-Control": "no-store" });
          res.end();
        } catch {
          res.writeHead(502, { "Content-Type": "text/plain" });
          res.end("Storage proxy error");
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), vitePluginStorageProxy()],
  publicDir: path.resolve(projectRoot, "client/public"),
  build: {
    outDir: path.resolve(projectRoot, "dist/public"),
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "client/src"),
    },
  },
  server: {
    host: true,
    allowedHosts: true,
  },
});
