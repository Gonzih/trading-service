import { describe, it, expect, beforeEach } from "vitest";
import { Storage } from "../src/storage.js";
import type { Config } from "../src/config.js";
import type { Wallet } from "../src/types.js";
import fs from "fs";
import os from "os";
import path from "path";

function tmpConfig(): Config {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trading-test-"));
  return {
    port: 8083,
    host: "localhost",
    idServiceUrl: "http://localhost:8080",
    encryptionKey: "a".repeat(64),
    dataDir,
    logLevel: "error",
    maxExchangesPerAgent: 5,
    defaultRateLimit: 60,
  };
}

function makeWallet(agentId: string, label: string): Wallet {
  return {
    id: `wallet_${Math.random().toString(36).slice(2, 14)}`,
    agentId,
    agentName: "test-agent",
    label,
    exchange: "binanceusdm",
    credentials: {
      apiKey: "encrypted",
      secret: "",
      iv: "aabb",
      tag: "ccdd",
    },
    sandbox: true,
    permissions: ["futures"],
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    status: "active",
  };
}

describe("Storage", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = new Storage(tmpConfig());
  });

  it("saves and loads a wallet", () => {
    const wallet = makeWallet("agent-1", "main");
    storage.saveWallet(wallet);

    const loaded = storage.loadWallet("agent-1", wallet.id);
    expect(loaded).not.toBeNull();
    expect(loaded!.label).toBe("main");
    expect(loaded!.exchange).toBe("binanceusdm");
  });

  it("returns null for nonexistent wallet", () => {
    expect(storage.loadWallet("nope", "nope")).toBeNull();
  });

  it("lists wallets for an agent", () => {
    const w1 = makeWallet("agent-1", "first");
    const w2 = makeWallet("agent-1", "second");
    storage.saveWallet(w1);
    storage.saveWallet(w2);

    const wallets = storage.listWallets("agent-1");
    expect(wallets).toHaveLength(2);
    expect(wallets.map((w) => w.label).sort()).toEqual(["first", "second"]);
  });

  it("deletes a wallet", () => {
    const wallet = makeWallet("agent-1", "delete-me");
    storage.saveWallet(wallet);
    expect(storage.loadWallet("agent-1", wallet.id)).not.toBeNull();

    const deleted = storage.deleteWallet("agent-1", wallet.id);
    expect(deleted).toBe(true);
    expect(storage.loadWallet("agent-1", wallet.id)).toBeNull();
  });

  it("counts wallets across agents", () => {
    storage.saveWallet(makeWallet("agent-1", "a"));
    storage.saveWallet(makeWallet("agent-2", "b"));
    storage.saveWallet(makeWallet("agent-2", "c"));

    expect(storage.countWallets()).toBe(3);
  });

  it("finds wallet by ID across agents", () => {
    const wallet = makeWallet("agent-1", "findme");
    storage.saveWallet(wallet);

    const found = storage.findWallet(wallet.id);
    expect(found).not.toBeNull();
    expect(found!.label).toBe("findme");
  });

  it("appends order records", () => {
    storage.appendOrder("agent-1", "wallet-1", {
      orderId: "123",
      action: "create",
    });
    storage.appendOrder("agent-1", "wallet-1", {
      orderId: "456",
      action: "close",
    });

    // Verify file exists and has 2 lines
    const config = (storage as any).config;
    const filePath = path.join(
      config.dataDir,
      "orders",
      "agent-1",
      "wallet-1.jsonl",
    );
    const content = fs.readFileSync(filePath, "utf-8").trim();
    const lines = content.split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]).orderId).toBe("123");
    expect(JSON.parse(lines[1]).orderId).toBe("456");
  });
});
