import { Router } from "express";
import { v4 as uuidv4 } from "uuid";
import type { Config } from "../config.js";
import type { Storage } from "../storage.js";
import type { ExchangePool } from "../exchange.js";
import type { AuthenticatedRequest } from "../auth.js";
import { authenticate } from "../auth.js";
import { encryptCredentials } from "../crypto.js";
import {
  RegisterWalletSchema,
  ok,
  err,
  toWalletPublic,
  type Wallet,
} from "../types.js";

function param(req: { params: Record<string, string | string[]> }, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? v[0] : v;
}

export function walletsRouter(
  config: Config,
  storage: Storage,
  exchangePool: ExchangePool,
): Router {
  const router = Router();
  const auth = authenticate(config);

  // POST /wallets — Register a new wallet
  router.post("/wallets", auth, (req: AuthenticatedRequest, res) => {
    const agent = req.agent!;
    const parsed = RegisterWalletSchema.safeParse(req.signedPayload);
    if (!parsed.success) {
      res.status(400).json(err("Invalid wallet registration", parsed.error.message));
      return;
    }

    const data = parsed.data;

    // Check wallet limit
    const existing = storage.listWallets(agent.agentId);
    if (existing.length >= config.maxExchangesPerAgent) {
      res
        .status(409)
        .json(
          err(
            `Maximum ${config.maxExchangesPerAgent} wallets per agent`,
            "Delete an existing wallet first",
          ),
        );
      return;
    }

    // Check duplicate label
    if (existing.some((w) => w.label === data.label)) {
      res.status(409).json(err(`Wallet label '${data.label}' already exists`));
      return;
    }

    // Encrypt credentials
    const encrypted = encryptCredentials(
      data.apiKey,
      data.secret,
      data.password,
      config.encryptionKey,
    );

    const wallet: Wallet = {
      id: `wallet_${uuidv4().replace(/-/g, "").slice(0, 12)}`,
      agentId: agent.agentId,
      agentName: agent.name,
      label: data.label,
      exchange: data.exchange,
      credentials: encrypted,
      sandbox: data.sandbox,
      permissions: data.permissions,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      status: "active",
    };

    storage.saveWallet(wallet);
    res.status(201).json(ok(toWalletPublic(wallet)));
  });

  // POST /wallets/list — List agent's wallets
  router.post("/wallets/list", auth, (req: AuthenticatedRequest, res) => {
    const agent = req.agent!;
    const wallets = storage.listWallets(agent.agentId);
    res.json(ok(wallets.map(toWalletPublic)));
  });

  // POST /wallets/:walletId/delete — Delete a wallet
  router.post(
    "/wallets/:walletId/delete",
    auth,
    (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const walletId = param(req, "walletId");

      const wallet = storage.loadWallet(agent.agentId, walletId);
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      if (wallet.agentId !== agent.agentId) {
        res.status(403).json(err("Not your wallet"));
        return;
      }

      exchangePool.remove(walletId);
      storage.deleteWallet(agent.agentId, walletId);
      res.json(ok({ deleted: true, walletId }));
    },
  );

  // POST /wallets/:walletId/validate — Test exchange connectivity
  router.post(
    "/wallets/:walletId/validate",
    auth,
    async (req: AuthenticatedRequest, res) => {
      const agent = req.agent!;
      const walletId = param(req, "walletId");

      const wallet = storage.loadWallet(agent.agentId, walletId);
      if (!wallet) {
        res.status(404).json(err("Wallet not found"));
        return;
      }

      if (wallet.agentId !== agent.agentId) {
        res.status(403).json(err("Not your wallet"));
        return;
      }

      try {
        const exchange = await exchangePool.getExchange(wallet);
        const balance = await exchange.fetchBalance();
        res.json(
          ok({
            valid: true,
            exchange: wallet.exchange,
            sandbox: wallet.sandbox,
            currencies: Object.keys(balance.total || {}).length,
          }),
        );
      } catch (e) {
        res.status(422).json(
          err(
            `Exchange validation failed: ${(e as Error).message}`,
            "Check API key and secret are correct",
          ),
        );
      }
    },
  );

  return router;
}
