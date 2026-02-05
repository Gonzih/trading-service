import { Router } from "express";
import ccxt, { type Exchange } from "ccxt";
import { ok, err } from "../types.js";

/** Cache of exchange instances for public (unauthenticated) market data. */
const publicExchanges = new Map<string, Exchange>();

async function getPublicExchange(exchangeId: string): Promise<Exchange> {
  const cached = publicExchanges.get(exchangeId);
  if (cached) return cached;

  const ExchangeClass = (ccxt as Record<string, any>)[exchangeId];
  if (!ExchangeClass) {
    throw new Error(`Unsupported exchange: ${exchangeId}`);
  }

  const exchange = new ExchangeClass({ enableRateLimit: true }) as Exchange;
  await exchange.loadMarkets();
  publicExchanges.set(exchangeId, exchange);
  return exchange;
}

function param(req: { params: Record<string, string | string[]> }, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? v[0] : v;
}

export function marketsRouter(): Router {
  const router = Router();

  // GET /markets/:exchange — List all markets
  router.get("/markets/:exchange", async (req, res) => {
    try {
      const exchange = await getPublicExchange(param(req, "exchange"));
      const symbols = Object.keys(exchange.markets);
      res.json(
        ok({
          exchange: param(req, "exchange"),
          count: symbols.length,
          symbols: symbols.slice(0, 500),
        }),
      );
    } catch (e) {
      res
        .status(422)
        .json(err(`Exchange error: ${(e as Error).message}`));
    }
  });

  // GET /markets/:exchange/ticker/:symbol — Get ticker
  router.get("/markets/:exchange/ticker/:symbol", async (req, res) => {
    try {
      const exchange = await getPublicExchange(param(req, "exchange"));
      const symbol = decodeURIComponent(param(req, "symbol"));
      const ticker = await exchange.fetchTicker(symbol);
      res.json(
        ok({
          symbol: ticker.symbol,
          last: ticker.last,
          bid: ticker.bid,
          ask: ticker.ask,
          high: ticker.high,
          low: ticker.low,
          volume: ticker.baseVolume,
          quoteVolume: ticker.quoteVolume,
          change: ticker.change,
          percentage: ticker.percentage,
          timestamp: ticker.datetime,
        }),
      );
    } catch (e) {
      res
        .status(422)
        .json(err(`Exchange error: ${(e as Error).message}`));
    }
  });

  // GET /markets/:exchange/orderbook/:symbol — Get order book
  router.get("/markets/:exchange/orderbook/:symbol", async (req, res) => {
    try {
      const exchange = await getPublicExchange(param(req, "exchange"));
      const symbol = decodeURIComponent(param(req, "symbol"));
      const book = await exchange.fetchOrderBook(symbol);
      res.json(
        ok({
          symbol,
          bids: book.bids.slice(0, 20),
          asks: book.asks.slice(0, 20),
          timestamp: book.datetime,
        }),
      );
    } catch (e) {
      res
        .status(422)
        .json(err(`Exchange error: ${(e as Error).message}`));
    }
  });

  return router;
}
