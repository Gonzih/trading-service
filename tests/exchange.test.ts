import { describe, it, expect } from "vitest";
import { ExchangePool } from "../src/exchange.js";
import ccxt from "ccxt";

describe("ExchangePool", () => {
  it("lists supported exchanges", () => {
    const exchanges = ExchangePool.supportedExchanges();
    expect(exchanges.length).toBeGreaterThan(50);
    expect(exchanges).toContain("binance");
    expect(exchanges).toContain("bybit");
    expect(exchanges).toContain("okx");
    expect(exchanges).toContain("kraken");
  });

  it("removes cached exchange", () => {
    const pool = new ExchangePool("a".repeat(64));
    // Just test that remove doesn't throw on missing key
    pool.remove("nonexistent");
  });
});

describe("CCXT basics", () => {
  it("can instantiate an exchange without credentials", () => {
    const exchange = new ccxt.binance({ enableRateLimit: true });
    expect(exchange.id).toBe("binance");
    expect(exchange.name).toBe("Binance");
  });

  it("has correct exchange metadata", () => {
    const exchange = new ccxt.bybit({ enableRateLimit: true });
    expect(exchange.id).toBe("bybit");
    expect(exchange.has.fetchTicker).toBeTruthy();
    expect(exchange.has.createOrder).toBeTruthy();
    expect(exchange.has.fetchBalance).toBeTruthy();
  });
});
