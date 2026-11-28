import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const MAX_DEV_SAVE_BYTES = 1024 * 1024;
const LOOPBACK_IPS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function isLoopbackHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  const hostname = hostHeader.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isValidPortfolioDataModule(content: string): boolean {
  return (
    content.startsWith("// Devarsh Vinod Portfolio") &&
    content.length > 500 &&
    content.length <= MAX_DEV_SAVE_BYTES &&
    content.includes("export const INITIAL_SETTINGS") &&
    content.includes("export const INITIAL_PROJECTS") &&
    content.includes("export const INITIAL_EXPERIENCE") &&
    content.includes("export const INITIAL_EDUCATION") &&
    content.includes("export const INITIAL_BLOGS")
  );
}

function localDevSavePlugin(): Plugin {
  return {
    name: "local-dev-save-plugin",
    configureServer(server) {
      server.middlewares.use("/__api/save-content", (req, res) => {
        if (req.method !== "POST") {
          res.writeHead(405, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Method not allowed" }));
          return;
        }

        const remoteAddr = req.socket?.remoteAddress || "";
        if (!LOOPBACK_IPS.has(remoteAddr) || !isLoopbackHost(req.headers.host)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Forbidden non-local request" }));
          return;
        }

        const secFetchSite = req.headers["sec-fetch-site"];
        if (secFetchSite && secFetchSite !== "same-origin") {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Forbidden cross-site request" }));
          return;
        }

        const origin = req.headers.origin;
        if (!origin) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Origin header required" }));
          return;
        }

        try {
          const originUrl = new URL(origin);
          const isLocal =
            originUrl.hostname === "localhost" ||
            originUrl.hostname === "127.0.0.1" ||
            originUrl.hostname === "[::1]";
          if (!isLocal || originUrl.host !== req.headers.host) {
            res.writeHead(403, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Forbidden cross-origin request" }));
            return;
          }
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid Origin header" }));
          return;
        }

        const contentType = req.headers["content-type"] || "";
        if (!contentType.toLowerCase().includes("application/json")) {
          res.writeHead(415, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unsupported media type" }));
          return;
        }

        let body = "";
        let totalBytes = 0;
        let aborted = false;

        req.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_DEV_SAVE_BYTES) {
            aborted = true;
            res.writeHead(413, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Payload too large" }));
            req.destroy();
            return;
          }
          body += chunk.toString("utf-8");
        });

        req.on("end", () => {
          if (aborted) return;
          try {
            const data = JSON.parse(body);
            if (data && typeof data.content === "string" && isValidPortfolioDataModule(data.content)) {
              const targetPath = resolve(__dirname, "src/data/portfolioData.ts");
              fs.writeFileSync(targetPath, data.content, "utf-8");
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ success: true, message: "Saved to disk" }));
              return;
            }
          } catch (err) {
            console.error("[Local Dev Save] Error writing portfolioData.ts:", err);
          }
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid or untrusted payload" }));
        });
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  base: "./",
  plugins: command === "serve" ? [tailwindcss(), localDevSavePlugin()] : [tailwindcss()],
  server: {
    host: "localhost",
    port: 3000,
    open: false,
  },
  build: {
    target: "esnext",
    minify: "esbuild",
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        notFound: resolve(__dirname, "404.html"),
      },
    },
  },
}));
