import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const publicDir = path.resolve(__dirname, "public");

function isAllowedStorageKey(rawKey: string) {
  if (!rawKey) return false;
  const decodePercentOnce = (value: string) => value.replace(/%[0-9a-fA-F]{2}/g, (match) => String.fromCharCode(parseInt(match.slice(1), 16)));
  const forms = [rawKey, decodePercentOnce(rawKey), decodePercentOnce(decodePercentOnce(rawKey))];
  return forms.every((form) => {
    if (/[\x00-\x1f\x7f\\]/.test(form)) return false;
    const segments = form.replace(/^\/+/, "").split("/");
    if (segments.some((segment) => segment === "." || segment === "..")) return false;
    if (segments[0] !== "public" || segments.some((segment) => segment === "")) return false;
    return true;
  });
}

app.use("/manus-storage", async (req, res, next) => {
  const key = (req.url || "").split("?")[0].replace(/^\/+/, "");
  if (!key) return res.status(400).send("Missing storage key");
  if (!isAllowedStorageKey(key)) return res.status(404).send("Not Found");

  const forgeBaseUrl = (process.env.BUILT_IN_FORGE_API_URL || "").replace(/\/+$/, "");
  const forgeKey = process.env.BUILT_IN_FORGE_API_KEY;
  if (!forgeBaseUrl || !forgeKey) return res.status(500).send("Storage proxy not configured");

  try {
    const forgeUrl = new URL("v1/storage/presign/get", `${forgeBaseUrl}/`);
    forgeUrl.searchParams.set("path", key);
    const forgeResponse = await fetch(forgeUrl, { headers: { Authorization: `Bearer ${forgeKey}` } });
    if (!forgeResponse.ok) return res.status(502).send("Storage backend error");
    const payload = await forgeResponse.json() as { url?: string };
    if (!payload.url) return res.status(502).send("Empty signed URL");
    res.redirect(307, payload.url);
  } catch {
    next(new Error("Storage proxy error"));
  }
});

app.use(express.static(publicDir, { index: "index.html" }));
app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`Honey Buzzy server listening on port ${port}`);
});
