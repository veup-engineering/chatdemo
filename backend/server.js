import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();   // loads an external .env if the user supplies one

// ---------------------------------------------------------------------
// Helper – read a required env var or abort the process
// ---------------------------------------------------------------------
function requiredEnv(name) {
  const val = process.env[name];
  if (!val || val.length === 0) {
    console.error(`❌  Missing required environment variable: ${name}`);
    console.error(
      `   • Provide it in a .env file and start the container with\n` +
      `     --env-file <path-to-.env>\n` +
      `   • Or pass it directly with -e ${name}=value`
    );
    process.exit(1);               // stop the Node process – Docker will mark the container as failed
  }
  return val;
}

// ---------------------------------------------------------------------
// REQUIRED configuration – the user MUST supply these
// ---------------------------------------------------------------------
const OPENWEBUI_BASE_URL   = requiredEnv("OPENWEBUI_BASE_URL");   // e.g. http://host.docker.internal:3000/v1
const OPENWEBUI_API_KEY    = requiredEnv("OPENWEBUI_API_KEY");    // OpenWebUI key (may be empty string if auth disabled)
const DEFAULT_MODEL        = requiredEnv("DEFAULT_MODEL");        // e.g. openai/gpt-4o-mini
const PROXY_SHARED_SECRET  = requiredEnv("PROXY_SHARED_SECRET");  // secret that the front‑end sends

// ---------------------------------------------------------------------
// Express app setup
// ---------------------------------------------------------------------
const app = express();
const PORT = 3001;

app.use(helmet());
app.use(express.json({ limit: "2mb" }));
app.use(cors({ origin: "*" }));
app.use(
  rateLimit({
    windowMs: 60_000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// -------------------------------------------------
// Simple shared‑secret middleware
// -------------------------------------------------
function checkSharedSecret(req, res, next) {
  const token = req.headers["x-proxy-secret"];
  if (!token || token !== PROXY_SHARED_SECRET) {
    return res.status(401).json({ error: "Invalid proxy secret" });
  }
  next();
}

// -------------------------------------------------
// Routes
// -------------------------------------------------
app.post("/api/chat", checkSharedSecret, async (req, res) => {
  try {
    const clientPayload = { ...req.body };

    // Force a model if the caller omitted it
    if (!clientPayload.model) clientPayload.model = DEFAULT_MODEL;

    // Forward to OpenWebUI
    const upstreamRes = await fetch(`${OPENWEBUI_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(OPENWEBUI_API_KEY && {
          Authorization: `Bearer ${OPENWEBUI_API_KEY}`,
        }),
      },
      body: JSON.stringify(clientPayload),
    });

    if (!upstreamRes.ok) {
      const txt = await upstreamRes.text();
      throw new Error(`OpenWebUI error ${upstreamRes.status}: ${txt}`);
    }

    // Pipe the streaming response back to the browser
    res.setHeader(
      "Content-Type",
      upstreamRes.headers.get("content-type") || "application/json"
    );
    upstreamRes.body.pipe(res);
  } catch (err) {
    console.error("[proxy] error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.listen(PORT, () => {
  console.log(`🔌 Proxy listening on http://0.0.0.0:${PORT}`);
});