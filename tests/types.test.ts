import { describe, it, expect } from "vitest";
import {
  RegisterWalletSchema,
  CreateOrderSchema,
  SignedRequestSchema,
  SetLeverageSchema,
  ClosePositionSchema,
  ok,
  err,
  toWalletPublic,
  type Wallet,
} from "../src/types.js";

describe("Zod schemas", () => {
  it("validates RegisterWalletSchema", () => {
    const valid = {
      label: "binance-main",
      exchange: "binanceusdm",
      apiKey: "key123",
      secret: "secret456",
      sandbox: true,
      permissions: ["futures"],
    };
    expect(RegisterWalletSchema.safeParse(valid).success).toBe(true);

    // Missing required field
    const invalid = { label: "test", exchange: "binance" };
    expect(RegisterWalletSchema.safeParse(invalid).success).toBe(false);

    // Empty permissions
    expect(
      RegisterWalletSchema.safeParse({ ...valid, permissions: [] }).success,
    ).toBe(false);
  });

  it("validates CreateOrderSchema", () => {
    const valid = {
      walletId: "wallet_abc",
      symbol: "BTC/USDT:USDT",
      type: "market",
      side: "buy",
      amount: 0.01,
    };
    expect(CreateOrderSchema.safeParse(valid).success).toBe(true);

    // With optional fields
    const withOptions = {
      ...valid,
      leverage: 10,
      marginMode: "isolated",
      stopLossPrice: 90000,
      takeProfitPrice: 110000,
    };
    expect(CreateOrderSchema.safeParse(withOptions).success).toBe(true);

    // Negative amount
    expect(
      CreateOrderSchema.safeParse({ ...valid, amount: -1 }).success,
    ).toBe(false);

    // Invalid side
    expect(
      CreateOrderSchema.safeParse({ ...valid, side: "hold" }).success,
    ).toBe(false);
  });

  it("validates SignedRequestSchema", () => {
    const valid = {
      payload: { action: "trade" },
      signature: "base64sig",
      kid: "kid_abc123",
      timestamp: "2026-02-04T12:00:00Z",
      nonce: "abc123",
    };
    expect(SignedRequestSchema.safeParse(valid).success).toBe(true);

    // Missing signature
    const noSig = { payload: {}, kid: "kid", timestamp: "t", nonce: "n" };
    expect(SignedRequestSchema.safeParse(noSig).success).toBe(false);
  });

  it("validates SetLeverageSchema", () => {
    expect(
      SetLeverageSchema.safeParse({
        symbol: "BTC/USDT:USDT",
        leverage: 10,
      }).success,
    ).toBe(true);

    // Leverage too high
    expect(
      SetLeverageSchema.safeParse({
        symbol: "BTC/USDT:USDT",
        leverage: 300,
      }).success,
    ).toBe(false);
  });

  it("validates ClosePositionSchema", () => {
    expect(
      ClosePositionSchema.safeParse({ symbol: "BTC/USDT:USDT" }).success,
    ).toBe(true);

    expect(
      ClosePositionSchema.safeParse({
        symbol: "BTC/USDT:USDT",
        amount: 0.5,
      }).success,
    ).toBe(true);
  });
});

describe("API response helpers", () => {
  it("ok() wraps data", () => {
    const resp = ok({ foo: "bar" });
    expect(resp.success).toBe(true);
    expect(resp.data).toEqual({ foo: "bar" });
    expect(resp.error).toBeUndefined();
  });

  it("err() wraps error", () => {
    const resp = err("something broke", "try again");
    expect(resp.success).toBe(false);
    expect(resp.error).toBe("something broke");
    expect(resp.hint).toBe("try again");
  });
});

describe("toWalletPublic", () => {
  it("strips credentials from wallet", () => {
    const wallet: Wallet = {
      id: "wallet_abc",
      agentId: "agent-1",
      agentName: "test",
      label: "main",
      exchange: "binance",
      credentials: {
        apiKey: "ENCRYPTED_DATA",
        secret: "",
        iv: "aabb",
        tag: "ccdd",
      },
      sandbox: false,
      permissions: ["spot"],
      createdAt: "2026-01-01T00:00:00Z",
      lastUsedAt: null,
      status: "active",
    };

    const pub = toWalletPublic(wallet);
    expect(pub.id).toBe("wallet_abc");
    expect(pub.label).toBe("main");
    expect((pub as any).credentials).toBeUndefined();
    expect((pub as any).agentId).toBeUndefined();
    expect((pub as any).agentName).toBeUndefined();
  });
});
