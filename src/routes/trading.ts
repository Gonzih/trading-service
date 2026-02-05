import { Router } from "express";
import type { Config } from "../config.js";
import type { Storage } from "../storage.js";
import type { ExchangePool } from "../exchange.js";
import type { AuthenticatedRequest } from "../auth.js";
import { authenticate } from "../auth.js";
import {
  CreateOrderSchema,
  CancelOrderSchema,
  ListOrdersSchema,
  GetPositionsSchema,
  ClosePositionSchema,
  SetLeverageSchema,
  GetBalanceSchema,
  ok,
  err,
  type OrderResponse,
  type PositionResponse,
  type Wallet,
} from "../types.js";

function param(req: { params: Record<string, string | string[]> }, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? v[0] : v;
}

function getWallet(
  storage: Storage,
  agentId: string,
  walletId: string,
): Wallet | null {
  const wallet = storage.findWallet(walletId);
  if (!wallet || wallet.agentId !== agentId) return null;
  return wallet;
}

export function tradingRouter(
  config: Config,
  storage: Storage,
  exchangePool: ExchangePool,
): Router {
  const router = Router();
  const auth = authenticate(config);

  // POST /wallets/:walletId/balance
  router.post(
    "/wallets/:walletId/balance",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = GetBalanceSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);
        const balance = await exchange.fetchBalance(
          parsed.data.type ? { type: parsed.data.type } : undefined,
        );
        res.json(
          ok({
            free: balance.free,
            used: balance.used,
            total: balance.total,
          }),
        );
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/orders
  router.post(
    "/wallets/:walletId/orders",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = CreateOrderSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid order request", parsed.error.message));
        return;
      }

      const data = parsed.data;

      try {
        const exchange = await exchangePool.getExchange(wallet);

        // Set leverage if specified
        if (data.leverage) {
          await exchange.setLeverage(data.leverage, data.symbol);
        }

        // Set margin mode if specified
        if (data.marginMode) {
          await exchange.setMarginMode(data.marginMode, data.symbol);
        }

        // Build params
        const params: Record<string, unknown> = { ...data.params };
        if (data.reduceOnly) params.reduceOnly = true;
        if (data.stopLossPrice) params.stopLossPrice = data.stopLossPrice;
        if (data.takeProfitPrice)
          params.takeProfitPrice = data.takeProfitPrice;

        const order = await exchangePool.createOrder(
          exchange,
          data.symbol,
          data.type,
          data.side,
          data.amount,
          data.price,
          Object.keys(params).length > 0 ? params : undefined,
        );

        // Update wallet lastUsedAt
        wallet.lastUsedAt = new Date().toISOString();
        storage.saveWallet(wallet);

        const response: OrderResponse = {
          orderId: order.id,
          walletId: wallet.id,
          symbol: order.symbol || data.symbol,
          type: order.type || data.type,
          side: order.side || data.side,
          amount: order.amount,
          price: order.price ?? null,
          cost: order.cost ?? null,
          status: order.status || "unknown",
          timestamp: order.datetime || new Date().toISOString(),
        };

        // Log order
        storage.appendOrder(agent.agentId, wallet.id, {
          ...response,
          action: "create",
        });

        // Async soulchain reporting (fire and forget)
        reportToSoulchain(config, agent.agentId, {
          action_type: data.reduceOnly ? "trade.close" : "trade.open",
          outcome: order.status === "closed" ? "success" : "pending",
          payload: {
            wallet: wallet.label,
            symbol: data.symbol,
            side: data.side,
            type: data.type,
            amount: data.amount,
            leverage: data.leverage,
            order_id: order.id,
            fill_price: order.price,
            cost: order.cost,
          },
        }).catch(() => {}); // Don't fail the request

        res.status(201).json(ok(response));
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/orders/:orderId/cancel
  router.post(
    "/wallets/:walletId/orders/:orderId/cancel",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = CancelOrderSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);
        const order = await exchangePool.cancelOrder(
          exchange,
          param(req, "orderId"),
          parsed.data.symbol,
        );
        res.json(
          ok({
            orderId: order.id,
            symbol: order.symbol,
            status: "canceled",
          }),
        );
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/orders/list
  router.post(
    "/wallets/:walletId/orders/list",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = ListOrdersSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);
        let orders;
        if (parsed.data.status === "open") {
          orders = await exchange.fetchOpenOrders(parsed.data.symbol);
        } else if (parsed.data.status === "closed") {
          orders = await exchange.fetchClosedOrders(parsed.data.symbol);
        } else {
          orders = await exchange.fetchOrders(parsed.data.symbol);
        }

        res.json(
          ok(
            orders.map((o) => ({
              orderId: o.id,
              symbol: o.symbol,
              type: o.type,
              side: o.side,
              amount: o.amount,
              price: o.price,
              cost: o.cost,
              status: o.status,
              timestamp: o.datetime,
            })),
          ),
        );
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/positions
  router.post(
    "/wallets/:walletId/positions",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = GetPositionsSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);
        const positions = await exchangePool.fetchPositions(
          exchange,
          parsed.data.symbols,
        );

        const result: PositionResponse[] = positions
          .filter((p) => p.contracts && p.contracts > 0)
          .map((p) => ({
            symbol: p.symbol,
            side: p.side || "long",
            contracts: p.contracts || 0,
            entryPrice: p.entryPrice || 0,
            markPrice: p.markPrice || 0,
            unrealizedPnl: p.unrealizedPnl || 0,
            liquidationPrice: p.liquidationPrice ?? null,
            leverage: p.leverage || 1,
            marginMode: p.marginMode || "cross",
            percentage: p.percentage || 0,
          }));

        res.json(ok(result));
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/positions/close
  router.post(
    "/wallets/:walletId/positions/close",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = ClosePositionSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);

        // Get current position to determine side
        const positions = await exchange.fetchPositions([parsed.data.symbol]);
        const position = positions.find(
          (p) => p.symbol === parsed.data.symbol && p.contracts && p.contracts > 0,
        );

        if (!position) {
          res.status(404).json(err("No open position for this symbol"));
          return;
        }

        const closeSide = position.side === "long" ? "sell" : "buy";
        const amount = parsed.data.amount || position.contracts || 0;

        const order = await exchange.createOrder(
          parsed.data.symbol,
          "market",
          closeSide,
          amount,
          undefined,
          { reduceOnly: true },
        );

        wallet.lastUsedAt = new Date().toISOString();
        storage.saveWallet(wallet);

        const response: OrderResponse = {
          orderId: order.id,
          walletId: wallet.id,
          symbol: order.symbol || parsed.data.symbol,
          type: "market",
          side: closeSide,
          amount: order.amount,
          price: order.price ?? null,
          cost: order.cost ?? null,
          status: order.status || "unknown",
          timestamp: order.datetime || new Date().toISOString(),
        };

        storage.appendOrder(agent.agentId, wallet.id, {
          ...response,
          action: "close",
        });

        reportToSoulchain(config, agent.agentId, {
          action_type: "trade.close",
          outcome: "success",
          payload: {
            wallet: wallet.label,
            symbol: parsed.data.symbol,
            side: closeSide,
            amount,
            order_id: order.id,
            fill_price: order.price,
            pnl: position.unrealizedPnl,
          },
        }).catch(() => {});

        res.json(ok(response));
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  // POST /wallets/:walletId/leverage
  router.post(
    "/wallets/:walletId/leverage",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const wallet = getWallet(storage, agent.agentId, param(req, "walletId"));
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      const parsed = SetLeverageSchema.safeParse(req.signedPayload);
      if (!parsed.success) {
        res.status(400).json(err("Invalid request", parsed.error.message));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);

        if (parsed.data.marginMode) {
          await exchange.setMarginMode(
            parsed.data.marginMode,
            parsed.data.symbol,
          );
        }

        await exchange.setLeverage(parsed.data.leverage, parsed.data.symbol);

        res.json(
          ok({
            symbol: parsed.data.symbol,
            leverage: parsed.data.leverage,
            marginMode: parsed.data.marginMode || "current",
          }),
        );
      } catch (e) {
        res
          .status(422)
          .json(err(`Exchange error: ${(e as Error).message}`));
      }
    },
  );

  return router;
}

/**
 * Report a trade action to the agent's soulchain via id-service.
 * This is fire-and-forget — failures are logged but don't block the response.
 */
async function reportToSoulchain(
  config: Config,
  _agentId: string,
  action: {
    action_type: string;
    outcome: string;
    payload: Record<string, unknown>;
  },
): Promise<void> {
  // TODO: implement soulchain reporting via id-service signed request
  // For now, just log
  console.log(
    `[soulchain] ${action.action_type}: ${JSON.stringify(action.payload)}`,
  );
}
