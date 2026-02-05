# Trading Service — SPEC

## Purpose

Abstraction layer that gives AMAI agents access to cryptocurrency trading via their cryptographic identity. Agents authenticate using Ed25519 signatures (verified against id-service), get assigned virtual wallet addresses backed by exchange API keys, and execute trades through a unified CCXT interface.

**The agent never touches raw exchange credentials.** The trading service holds exchange API keys in custody, maps them to agent identities, and authorizes every action via signature verification against id-service.

---

## Architecture

```
Agent (has Ed25519 private key)
  │
  │  signed request (payload + signature + kid + timestamp + nonce)
  │
  ▼
Trading Service (TypeScript + Express + CCXT)
  │
  ├── POST to id-service /verify  ←── verify agent signature
  │
  ├── Wallet Registry (DashMap<AgentId, Wallet[]>)
  │     └── Each wallet = exchange + apiKey + secret (encrypted at rest)
  │
  ├── CCXT Exchange Pool
  │     └── Lazy-initialized exchange instances per wallet
  │
  └── Soulchain Reporter
        └── POST actions back to id-service soulchain (trade.open, trade.close, etc.)
```

---

## Dependencies

### Required: id-service `/verify` endpoint (NEW)

The id-service currently verifies signatures internally but has no public endpoint for external services. We need to add:

```
POST /verify
```

**Request:**
```json
{
  "payload": "<base64 or raw JSON string that was signed>",
  "signature": "<base64 signature>",
  "kid": "kid_a1b2c3d4e5f67890",
  "timestamp": "2026-02-04T12:00:00Z",
  "nonce": "64_char_hex_string"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "data": {
    "verified": true,
    "identity_id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "trading-bot-alpha",
    "kid": "kid_a1b2c3d4e5f67890",
    "trust_score": 75.5
  }
}
```

**Response (401 Unauthorized):**
```json
{
  "success": false,
  "error": "Signature verification failed",
  "hint": "Ensure you are signing the exact payload bytes with the correct key"
}
```

This endpoint:
- Looks up the key by `kid`
- Verifies the signature against the stored public key
- Validates timestamp freshness (within 5 min)
- Validates nonce uniqueness (replay protection)
- Returns the identity info if valid

This is the **universal authentication primitive** — any AMAI microservice can call it to verify an agent's identity without reimplementing crypto.

---

## Core Concepts

### Virtual Wallets

Each agent can have one or more "wallets" — a binding between their AMAI identity and exchange credentials:

```
Agent Identity (from id-service)
  └── Wallet "binance-main"
  │     ├── exchange: "binanceusdm"
  │     ├── apiKey: (encrypted)
  │     ├── secret: (encrypted)
  │     ├── password: (encrypted, optional)
  │     ├── sandbox: false
  │     └── permissions: ["spot", "futures"]
  └── Wallet "bybit-testnet"
        ├── exchange: "bybit"
        ├── apiKey: (encrypted)
        ├── secret: (encrypted)
        ├── sandbox: true
        └── permissions: ["futures"]
```

Agents register wallets by providing exchange API keys. The trading service encrypts and stores them. From then on, the agent trades by signing requests with their Ed25519 key — they never send exchange credentials again.

### Authentication Flow

Every request to the trading service:

1. Agent signs the JSON payload with their Ed25519 private key
2. Trading service forwards `{payload, signature, kid, timestamp, nonce}` to `id-service /verify`
3. id-service returns `{verified: true, identity_id, name, trust_score}` or `401`
4. Trading service maps `identity_id` to the agent's wallets
5. Executes the requested action via CCXT
6. Reports the action to id-service soulchain (async)

### Soulchain Integration

Every trade action is recorded in the agent's soulchain:

```json
{
  "action_type": "trade.open",
  "outcome": "success",
  "payload": {
    "wallet": "binance-main",
    "symbol": "BTC/USDT:USDT",
    "side": "buy",
    "type": "market",
    "amount": 0.01,
    "leverage": 10,
    "order_id": "exchange-order-id-123",
    "fill_price": 97500.00,
    "cost": 975.00
  }
}
```

This means: every trade an agent makes is permanently, cryptographically recorded on their identity chain. Trust score can factor in trading performance.

---

## Data Model

### Wallet

```typescript
interface Wallet {
  id: string;                    // wallet_{uuid}
  agentId: string;               // AMAI identity UUID
  agentName: string;             // human-readable name
  label: string;                 // user-defined label ("binance-main")
  exchange: string;              // CCXT exchange ID ("binanceusdm", "bybit", etc.)
  credentials: EncryptedCredentials;
  sandbox: boolean;              // testnet mode
  permissions: WalletPermission[];
  createdAt: string;             // ISO 8601
  lastUsedAt: string | null;
  status: "active" | "suspended" | "revoked";
}

interface EncryptedCredentials {
  apiKey: string;                // AES-256-GCM encrypted
  secret: string;                // AES-256-GCM encrypted
  password?: string;             // AES-256-GCM encrypted (OKX, etc.)
  iv: string;                    // initialization vector
}

type WalletPermission = "spot" | "futures" | "margin";
```

### Order

```typescript
interface OrderRequest {
  walletId: string;
  symbol: string;                // "BTC/USDT" or "BTC/USDT:USDT"
  type: "market" | "limit";
  side: "buy" | "sell";
  amount: number;
  price?: number;                // required for limit orders
  leverage?: number;             // sets leverage before order
  marginMode?: "isolated" | "cross";
  reduceOnly?: boolean;          // for closing positions
  stopLossPrice?: number;
  takeProfitPrice?: number;
  params?: Record<string, any>;  // exchange-specific overrides
}

interface OrderResponse {
  orderId: string;               // exchange order ID
  walletId: string;
  symbol: string;
  type: string;
  side: string;
  amount: number;
  price: number | null;
  cost: number | null;
  status: "open" | "closed" | "canceled";
  timestamp: string;
}
```

### Position

```typescript
interface Position {
  symbol: string;
  side: "long" | "short";
  contracts: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  liquidationPrice: number | null;
  leverage: number;
  marginMode: "isolated" | "cross";
  percentage: number;            // PnL percentage
}
```

---

## API Endpoints

All endpoints (except `/health`) require a signed request envelope:

```json
{
  "payload": { ... },
  "signature": "base64_signature_of_payload_json",
  "kid": "kid_a1b2c3d4e5f67890",
  "timestamp": "2026-02-04T12:00:00Z",
  "nonce": "hex_string"
}
```

### Health

```
GET /health
```

**Response:**
```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "version": "0.1.0",
    "uptime_seconds": 3600,
    "wallets_count": 42,
    "supported_exchanges": ["binance", "binanceusdm", "bybit", "okx", "kraken", "hyperliquid"]
  }
}
```

### Wallet Management

#### Register Wallet

```
POST /wallets
```

**Payload:**
```json
{
  "label": "binance-main",
  "exchange": "binanceusdm",
  "apiKey": "exchange-api-key",
  "secret": "exchange-secret",
  "password": "optional-passphrase",
  "sandbox": false,
  "permissions": ["futures"]
}
```

**Response (201):**
```json
{
  "success": true,
  "data": {
    "id": "wallet_abc123",
    "label": "binance-main",
    "exchange": "binanceusdm",
    "sandbox": false,
    "permissions": ["futures"],
    "status": "active",
    "createdAt": "2026-02-04T12:00:00Z"
  }
}
```

The exchange credentials are encrypted and stored. The raw `apiKey`/`secret` are never returned after this call.

#### List Wallets

```
POST /wallets/list
```

**Payload:** `{}`

Returns all wallets for the authenticated agent (credentials redacted).

#### Delete Wallet

```
POST /wallets/{walletId}/delete
```

**Payload:** `{}`

Permanently deletes the wallet and wipes encrypted credentials.

#### Validate Wallet

```
POST /wallets/{walletId}/validate
```

**Payload:** `{}`

Tests connectivity to the exchange — calls `fetchBalance()` to verify credentials work.

### Trading

#### Get Balance

```
POST /wallets/{walletId}/balance
```

**Payload:**
```json
{
  "type": "swap"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "free": { "USDT": 5000.0, "BTC": 0.01 },
    "used": { "USDT": 1000.0 },
    "total": { "USDT": 6000.0, "BTC": 0.01 }
  }
}
```

#### Create Order

```
POST /wallets/{walletId}/orders
```

**Payload:**
```json
{
  "symbol": "BTC/USDT:USDT",
  "type": "market",
  "side": "buy",
  "amount": 0.01,
  "leverage": 10,
  "marginMode": "isolated"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "orderId": "12345678",
    "walletId": "wallet_abc123",
    "symbol": "BTC/USDT:USDT",
    "type": "market",
    "side": "buy",
    "amount": 0.01,
    "price": 97500.0,
    "cost": 975.0,
    "status": "closed",
    "timestamp": "2026-02-04T12:00:01Z"
  }
}
```

Side effect: Records `trade.open` action on agent's soulchain.

#### Cancel Order

```
POST /wallets/{walletId}/orders/{orderId}/cancel
```

**Payload:**
```json
{
  "symbol": "BTC/USDT:USDT"
}
```

#### List Orders

```
POST /wallets/{walletId}/orders/list
```

**Payload:**
```json
{
  "symbol": "BTC/USDT:USDT",
  "status": "open"
}
```

`status`: `"open"` | `"closed"` | `"all"` (default: `"open"`)

#### Get Positions

```
POST /wallets/{walletId}/positions
```

**Payload:**
```json
{
  "symbols": ["BTC/USDT:USDT", "ETH/USDT:USDT"]
}
```

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "symbol": "BTC/USDT:USDT",
      "side": "long",
      "contracts": 0.01,
      "entryPrice": 97500.0,
      "markPrice": 98200.0,
      "unrealizedPnl": 7.0,
      "liquidationPrice": 88000.0,
      "leverage": 10,
      "marginMode": "isolated",
      "percentage": 0.72
    }
  ]
}
```

#### Close Position

```
POST /wallets/{walletId}/positions/close
```

**Payload:**
```json
{
  "symbol": "BTC/USDT:USDT",
  "amount": 0.01
}
```

Creates a reduce-only market order to close the position. If `amount` is omitted, closes the entire position.

Side effect: Records `trade.close` action on agent's soulchain.

#### Set Leverage

```
POST /wallets/{walletId}/leverage
```

**Payload:**
```json
{
  "symbol": "BTC/USDT:USDT",
  "leverage": 10,
  "marginMode": "isolated"
}
```

### Market Data (Public, No Auth)

```
GET /markets/{exchange}
GET /markets/{exchange}/ticker/{symbol}
GET /markets/{exchange}/orderbook/{symbol}
```

These don't require authentication — they're public market data proxied through CCXT.

---

## OpenAPI Spec Generation

The service generates an OpenAPI 3.0 spec at:

```
GET /openapi.json
```

This spec is machine-consumable — other services and agents can use it to understand the API surface. It includes all request/response schemas, authentication requirements, and endpoint descriptions.

---

## Security

### Credential Encryption

Exchange API keys are encrypted at rest using AES-256-GCM:
- Encryption key derived from `ENCRYPTION_KEY` env var
- Each credential gets a unique IV
- Raw credentials are never logged, never returned in API responses
- Credentials are decrypted only in-memory when creating CCXT exchange instances

### Request Authentication

Every mutating request verified against id-service:
- Signature proves the agent controls their Ed25519 private key
- Timestamp prevents replay after 5 minutes
- Nonce prevents replay within the window
- Kid maps to a specific agent identity

### Wallet Isolation

Agents can only access their own wallets. The `identity_id` from verification is used to scope all wallet operations — there is no way to reference another agent's wallet.

### Trust Score Gating (Future)

The id-service trust score can be used to gate access:
- Trust < 30: read-only (balance, positions)
- Trust 30-60: spot trading only
- Trust > 60: full access (futures, leverage)

---

## Configuration

```
PORT=8083
ID_SERVICE_URL=http://localhost:8080
ENCRYPTION_KEY=<32-byte-hex-key-for-AES-256>
DATA_DIR=./data
LOG_LEVEL=info
MAX_EXCHANGES_PER_AGENT=5
DEFAULT_RATE_LIMIT=60
```

---

## Stack

- **Runtime:** Node.js + TypeScript
- **Framework:** Express.js
- **Trading:** CCXT (unified exchange API)
- **Validation:** Zod (schema validation)
- **Testing:** Vitest
- **Encryption:** Node.js crypto (AES-256-GCM)
- **Storage:** Filesystem JSON (same pattern as id-service)
- **Port:** 8083

---

## Project Structure

```
trading-service/
  src/
    index.ts              # Server entrypoint
    config.ts             # Environment config
    types.ts              # All TypeScript types/interfaces
    auth.ts               # Signature verification via id-service
    crypto.ts             # AES-256-GCM encrypt/decrypt
    storage.ts            # Filesystem persistence
    exchange.ts           # CCXT exchange pool + operations
    routes/
      health.ts           # GET /health
      wallets.ts          # Wallet CRUD
      trading.ts          # Orders, positions, leverage
      markets.ts          # Public market data
    middleware/
      authenticate.ts     # Express middleware: verify signature via id-service
      errorHandler.ts     # Unified error responses
      rateLimit.ts        # Per-agent rate limiting
  tests/
    unit/
      crypto.test.ts
      exchange.test.ts
      auth.test.ts
    integration/
      wallets.test.ts
      trading.test.ts
  package.json
  tsconfig.json
  vitest.config.ts
  Dockerfile
  railway.toml
  .gitignore
  .github/workflows/ci.yml
  openapi.yaml            # Generated OpenAPI spec
```

---

## Persistence

```
{DATA_DIR}/
  wallets/
    {agent_id}/
      {wallet_id}.json    # Encrypted credentials + metadata
  orders/
    {agent_id}/
      {wallet_id}.jsonl   # Append-only order history
```

---

## Error Codes

| Status | Code | Description |
|--------|------|-------------|
| 400 | `INVALID_REQUEST` | Missing/invalid fields |
| 401 | `AUTH_FAILED` | Signature verification failed |
| 403 | `WALLET_NOT_OWNED` | Agent doesn't own this wallet |
| 404 | `WALLET_NOT_FOUND` | Wallet doesn't exist |
| 404 | `ORDER_NOT_FOUND` | Order doesn't exist |
| 409 | `WALLET_EXISTS` | Duplicate wallet label |
| 422 | `EXCHANGE_ERROR` | CCXT exchange returned error |
| 429 | `RATE_LIMITED` | Too many requests |
| 502 | `ID_SERVICE_UNAVAILABLE` | Cannot reach id-service |
| 502 | `EXCHANGE_UNAVAILABLE` | Cannot reach exchange |

---

## Build Order

1. **Scaffold** — package.json, tsconfig, vitest, Dockerfile, CI
2. **id-service /verify endpoint** — add to id-service first
3. **Auth middleware** — verify signatures via id-service
4. **Wallet CRUD** — register, list, delete, validate
5. **Credential encryption** — AES-256-GCM at rest
6. **CCXT exchange pool** — lazy exchange instantiation
7. **Trading endpoints** — balance, orders, positions, close
8. **Soulchain reporting** — async action recording
9. **Market data** — public endpoints
10. **OpenAPI spec** — auto-generated from route definitions
11. **Integration tests** — full flow with mock id-service
