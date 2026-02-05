import { Router } from "express";
import type { Config } from "../config.js";
import type { Storage } from "../storage.js";
import { ExchangePool } from "../exchange.js";
import { ok } from "../types.js";

const startTime = Date.now();

export function healthRouter(config: Config, storage: Storage): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json(
      ok({
        status: "healthy",
        version: "0.1.0",
        uptime_seconds: Math.floor((Date.now() - startTime) / 1000),
        wallets_count: storage.countWallets(),
        supported_exchanges: ExchangePool.supportedExchanges().slice(0, 20),
      }),
    );
  });

  return router;
}
