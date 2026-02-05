import express from "express";
import { loadConfig } from "./config.js";
import { Storage } from "./storage.js";
import { ExchangePool } from "./exchange.js";
import { healthRouter } from "./routes/health.js";
import { walletsRouter } from "./routes/wallets.js";
import { tradingRouter } from "./routes/trading.js";
import { marketsRouter } from "./routes/markets.js";
import { ok } from "./types.js";
import { openApiSpec } from "./openapi.js";

const config = loadConfig();
const storage = new Storage(config);
const exchangePool = new ExchangePool(config.encryptionKey);

const app = express();
app.use(express.json({ limit: "1mb" }));

// Routes
app.use(healthRouter(config, storage));
app.use(walletsRouter(config, storage, exchangePool));
app.use(tradingRouter(config, storage, exchangePool));
app.use(marketsRouter());

// OpenAPI spec
app.get("/openapi.json", (_req, res) => {
  res.json(openApiSpec());
});

// Root
app.get("/", (_req, res) => {
  res.json(
    ok({
      service: "AMAI Trading Service",
      version: "0.1.0",
      description:
        "Agent-authenticated cryptocurrency trading via cryptographic identity",
      docs: "/openapi.json",
      health: "/health",
    }),
  );
});

app.listen(config.port, config.host, () => {
  console.log(
    `[trading-service] listening on ${config.host}:${config.port}`,
  );
  console.log(`[trading-service] id-service: ${config.idServiceUrl}`);
  console.log(`[trading-service] data dir: ${config.dataDir}`);
});

export { app, config, storage, exchangePool };
