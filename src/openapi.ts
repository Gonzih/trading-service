/**
 * OpenAPI 3.0 spec for the Trading Service.
 * Served at GET /openapi.json
 */
export function openApiSpec(): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: {
      title: "AMAI Trading Service",
      version: "0.1.0",
      description:
        "Agent-authenticated cryptocurrency trading via CCXT. Agents authenticate using Ed25519 signatures verified against the AMAI Identity Service.",
    },
    servers: [
      { url: "http://localhost:8083", description: "Local development" },
    ],
    paths: {
      "/health": {
        get: {
          summary: "Health check",
          operationId: "getHealth",
          tags: ["Health"],
          responses: {
            "200": {
              description: "Service is healthy",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
          },
        },
      },
      "/wallets": {
        post: {
          summary: "Register a new exchange wallet",
          operationId: "registerWallet",
          tags: ["Wallets"],
          requestBody: {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SignedRequest" },
              },
            },
          },
          responses: {
            "201": { description: "Wallet created" },
            "400": { description: "Invalid request" },
            "401": { description: "Authentication failed" },
            "409": { description: "Wallet limit reached or label exists" },
          },
        },
      },
      "/wallets/list": {
        post: {
          summary: "List agent's wallets",
          operationId: "listWallets",
          tags: ["Wallets"],
          requestBody: {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SignedRequest" },
              },
            },
          },
          responses: { "200": { description: "List of wallets" } },
        },
      },
      "/wallets/{walletId}/delete": {
        post: {
          summary: "Delete a wallet",
          operationId: "deleteWallet",
          tags: ["Wallets"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Wallet deleted" },
            "404": { description: "Wallet not found" },
          },
        },
      },
      "/wallets/{walletId}/validate": {
        post: {
          summary: "Validate exchange credentials",
          operationId: "validateWallet",
          tags: ["Wallets"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Credentials valid" },
            "422": { description: "Exchange validation failed" },
          },
        },
      },
      "/wallets/{walletId}/balance": {
        post: {
          summary: "Get wallet balance",
          operationId: "getBalance",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Balance data" } },
        },
      },
      "/wallets/{walletId}/orders": {
        post: {
          summary: "Create a new order",
          operationId: "createOrder",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "201": { description: "Order created" },
            "422": { description: "Exchange error" },
          },
        },
      },
      "/wallets/{walletId}/orders/{orderId}/cancel": {
        post: {
          summary: "Cancel an order",
          operationId: "cancelOrder",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
            {
              name: "orderId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Order canceled" } },
        },
      },
      "/wallets/{walletId}/orders/list": {
        post: {
          summary: "List orders",
          operationId: "listOrders",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "List of orders" } },
        },
      },
      "/wallets/{walletId}/positions": {
        post: {
          summary: "Get open positions",
          operationId: "getPositions",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "List of positions" } },
        },
      },
      "/wallets/{walletId}/positions/close": {
        post: {
          summary: "Close a position",
          operationId: "closePosition",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Position closed" } },
        },
      },
      "/wallets/{walletId}/leverage": {
        post: {
          summary: "Set leverage for a symbol",
          operationId: "setLeverage",
          tags: ["Trading"],
          parameters: [
            {
              name: "walletId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Leverage set" } },
        },
      },
      "/markets/{exchange}": {
        get: {
          summary: "List exchange markets (public)",
          operationId: "listMarkets",
          tags: ["Markets"],
          parameters: [
            {
              name: "exchange",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Market list" } },
        },
      },
      "/markets/{exchange}/ticker/{symbol}": {
        get: {
          summary: "Get ticker (public)",
          operationId: "getTicker",
          tags: ["Markets"],
          parameters: [
            {
              name: "exchange",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
            {
              name: "symbol",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Ticker data" } },
        },
      },
      "/markets/{exchange}/orderbook/{symbol}": {
        get: {
          summary: "Get order book (public)",
          operationId: "getOrderBook",
          tags: ["Markets"],
          parameters: [
            {
              name: "exchange",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
            {
              name: "symbol",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: { "200": { description: "Order book" } },
        },
      },
      "/openapi.json": {
        get: {
          summary: "OpenAPI specification",
          operationId: "getOpenApiSpec",
          tags: ["Docs"],
          responses: {
            "200": { description: "OpenAPI 3.0 JSON spec" },
          },
        },
      },
    },
    components: {
      schemas: {
        SignedRequest: {
          type: "object",
          required: ["payload", "signature", "kid", "timestamp", "nonce"],
          properties: {
            payload: { description: "The action-specific request payload" },
            signature: {
              type: "string",
              description: "Base64 Ed25519 signature of JSON payload",
            },
            kid: {
              type: "string",
              description: "Key ID from AMAI Identity Service",
            },
            timestamp: {
              type: "string",
              format: "date-time",
              description: "ISO 8601 timestamp (within 5 min of server)",
            },
            nonce: {
              type: "string",
              description: "Unique hex nonce for replay protection",
            },
          },
        },
        HealthResponse: {
          type: "object",
          properties: {
            success: { type: "boolean" },
            data: {
              type: "object",
              properties: {
                status: { type: "string" },
                version: { type: "string" },
                uptime_seconds: { type: "number" },
                wallets_count: { type: "number" },
                supported_exchanges: {
                  type: "array",
                  items: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
  };
}
