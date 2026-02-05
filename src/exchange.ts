import ccxt, { type Exchange, type Order, type Position } from "ccxt";
import type { Wallet } from "./types.js";
import { decryptCredentials } from "./crypto.js";

/**
 * Lazy pool of CCXT exchange instances.
 * Each wallet gets its own exchange instance (credentials differ).
 */
export class ExchangePool {
  private instances = new Map<string, Exchange>();

  constructor(private encryptionKey: string) {}

  /**
   * Get or create a CCXT exchange instance for a wallet.
   */
  async getExchange(wallet: Wallet): Promise<Exchange> {
    const cached = this.instances.get(wallet.id);
    if (cached) return cached;

    const creds = decryptCredentials(wallet.credentials, this.encryptionKey);

    const ExchangeClass = (ccxt as Record<string, any>)[wallet.exchange];
    if (!ExchangeClass) {
      throw new Error(`Unsupported exchange: ${wallet.exchange}`);
    }

    const exchange = new ExchangeClass({
      apiKey: creds.apiKey,
      secret: creds.secret,
      password: creds.password,
      enableRateLimit: true,
      sandbox: wallet.sandbox,
    }) as Exchange;

    await exchange.loadMarkets();
    this.instances.set(wallet.id, exchange);
    return exchange;
  }

  /**
   * Remove a cached exchange instance (on wallet delete).
   */
  remove(walletId: string): void {
    this.instances.delete(walletId);
  }

  /**
   * Create an order on the exchange.
   */
  async createOrder(
    exchange: Exchange,
    symbol: string,
    type: string,
    side: string,
    amount: number,
    price?: number,
    params?: Record<string, unknown>,
  ): Promise<Order> {
    return exchange.createOrder(symbol, type, side, amount, price, params);
  }

  /**
   * Cancel an order.
   */
  async cancelOrder(
    exchange: Exchange,
    orderId: string,
    symbol: string,
  ): Promise<Order> {
    return exchange.cancelOrder(orderId, symbol);
  }

  /**
   * Fetch open positions.
   */
  async fetchPositions(
    exchange: Exchange,
    symbols?: string[],
  ): Promise<Position[]> {
    return exchange.fetchPositions(symbols);
  }

  /**
   * Set leverage for a symbol.
   */
  async setLeverage(
    exchange: Exchange,
    leverage: number,
    symbol: string,
  ): Promise<void> {
    await exchange.setLeverage(leverage, symbol);
  }

  /**
   * Set margin mode for a symbol.
   */
  async setMarginMode(
    exchange: Exchange,
    mode: string,
    symbol: string,
  ): Promise<void> {
    await exchange.setMarginMode(mode, symbol);
  }

  /** List supported exchange IDs. */
  static supportedExchanges(): string[] {
    return ccxt.exchanges;
  }
}
