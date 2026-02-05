import { z } from "zod";

// ── Wallet Types ──────────────────────────────────────────────

export const WalletPermission = z.enum(["spot", "futures", "margin"]);
export type WalletPermission = z.infer<typeof WalletPermission>;

export const WalletStatus = z.enum(["active", "suspended", "revoked"]);
export type WalletStatus = z.infer<typeof WalletStatus>;

export interface EncryptedCredentials {
  apiKey: string; // AES-256-GCM encrypted, base64
  secret: string; // AES-256-GCM encrypted, base64
  password?: string; // AES-256-GCM encrypted, base64 (OKX etc.)
  iv: string; // initialization vector, hex
  tag: string; // auth tag, hex
}

export interface Wallet {
  id: string;
  agentId: string;
  agentName: string;
  label: string;
  exchange: string;
  credentials: EncryptedCredentials;
  sandbox: boolean;
  permissions: WalletPermission[];
  createdAt: string;
  lastUsedAt: string | null;
  status: WalletStatus;
}

/** Wallet view returned in API responses (credentials redacted) */
export interface WalletPublic {
  id: string;
  label: string;
  exchange: string;
  sandbox: boolean;
  permissions: WalletPermission[];
  status: WalletStatus;
  createdAt: string;
  lastUsedAt: string | null;
}

export function toWalletPublic(w: Wallet): WalletPublic {
  return {
    id: w.id,
    label: w.label,
    exchange: w.exchange,
    sandbox: w.sandbox,
    permissions: w.permissions,
    status: w.status,
    createdAt: w.createdAt,
    lastUsedAt: w.lastUsedAt,
  };
}

// ── Request Schemas (Zod Validation) ──────────────────────────

export const RegisterWalletSchema = z.object({
  label: z.string().min(1).max(64),
  exchange: z.string().min(1).max(64),
  apiKey: z.string().min(1),
  secret: z.string().min(1),
  password: z.string().optional(),
  sandbox: z.boolean().default(false),
  permissions: z.array(WalletPermission).min(1),
});
export type RegisterWalletRequest = z.infer<typeof RegisterWalletSchema>;

export const CreateOrderSchema = z.object({
  walletId: z.string(),
  symbol: z.string().min(1),
  type: z.enum(["market", "limit"]),
  side: z.enum(["buy", "sell"]),
  amount: z.number().positive(),
  price: z.number().positive().optional(),
  leverage: z.number().int().min(1).max(200).optional(),
  marginMode: z.enum(["isolated", "cross"]).optional(),
  reduceOnly: z.boolean().optional(),
  stopLossPrice: z.number().positive().optional(),
  takeProfitPrice: z.number().positive().optional(),
  params: z.record(z.any()).optional(),
});
export type CreateOrderRequest = z.infer<typeof CreateOrderSchema>;

export const CancelOrderSchema = z.object({
  symbol: z.string().min(1),
});
export type CancelOrderRequest = z.infer<typeof CancelOrderSchema>;

export const ListOrdersSchema = z.object({
  symbol: z.string().min(1).optional(),
  status: z.enum(["open", "closed", "all"]).default("open"),
});
export type ListOrdersRequest = z.infer<typeof ListOrdersSchema>;

export const GetPositionsSchema = z.object({
  symbols: z.array(z.string()).optional(),
});
export type GetPositionsRequest = z.infer<typeof GetPositionsSchema>;

export const ClosePositionSchema = z.object({
  symbol: z.string().min(1),
  amount: z.number().positive().optional(),
});
export type ClosePositionRequest = z.infer<typeof ClosePositionSchema>;

export const SetLeverageSchema = z.object({
  symbol: z.string().min(1),
  leverage: z.number().int().min(1).max(200),
  marginMode: z.enum(["isolated", "cross"]).optional(),
});
export type SetLeverageRequest = z.infer<typeof SetLeverageSchema>;

export const GetBalanceSchema = z.object({
  type: z.enum(["spot", "swap", "future", "margin"]).optional(),
});
export type GetBalanceRequest = z.infer<typeof GetBalanceSchema>;

export const SwitchModeSchema = z.object({
  mode: z.enum(["record", "replay"]),
});

// ── Signed Request Envelope ───────────────────────────────────

export const SignedRequestSchema = z.object({
  payload: z.any(),
  signature: z.string().min(1),
  kid: z.string().min(1),
  timestamp: z.string().min(1),
  nonce: z.string().min(1),
});
export type SignedRequest = z.infer<typeof SignedRequestSchema>;

// ── Verify Response from id-service ───────────────────────────

export interface VerifyResponse {
  verified: boolean;
  identity_id: string;
  name: string;
  kid: string;
  trust_score: number;
}

// ── API Response Wrapper ──────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  hint?: string;
}

export function ok<T>(data: T): ApiResponse<T> {
  return { success: true, data };
}

export function err(error: string, hint?: string): ApiResponse {
  return { success: false, error, hint };
}

// ── Order / Position Types ────────────────────────────────────

export interface OrderResponse {
  orderId: string;
  walletId: string;
  symbol: string;
  type: string;
  side: string;
  amount: number;
  price: number | null;
  cost: number | null;
  status: string;
  timestamp: string;
}

export interface PositionResponse {
  symbol: string;
  side: string;
  contracts: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  liquidationPrice: number | null;
  leverage: number;
  marginMode: string;
  percentage: number;
}
