import path from "path";

export interface Config {
  port: number;
  host: string;
  idServiceUrl: string;
  encryptionKey: string;
  dataDir: string;
  logLevel: string;
  maxExchangesPerAgent: number;
  defaultRateLimit: number;
}

export function loadConfig(): Config {
  const encryptionKey = process.env.ENCRYPTION_KEY || "";
  if (!encryptionKey && process.env.NODE_ENV === "production") {
    throw new Error("ENCRYPTION_KEY is required in production");
  }

  return {
    port: parseInt(process.env.PORT || "8083", 10),
    host: process.env.HOST || "0.0.0.0",
    idServiceUrl: process.env.ID_SERVICE_URL || "http://localhost:8080",
    encryptionKey:
      encryptionKey || "0".repeat(64), // 32-byte hex key, zeroed for dev
    dataDir: process.env.DATA_DIR || "./data",
    logLevel: process.env.LOG_LEVEL || "info",
    maxExchangesPerAgent: parseInt(
      process.env.MAX_EXCHANGES_PER_AGENT || "5",
      10,
    ),
    defaultRateLimit: parseInt(process.env.DEFAULT_RATE_LIMIT || "60", 10),
  };
}

export function walletsDir(config: Config): string {
  return path.join(config.dataDir, "wallets");
}

export function agentWalletsDir(config: Config, agentId: string): string {
  return path.join(walletsDir(config), agentId);
}

export function ordersDir(config: Config): string {
  return path.join(config.dataDir, "orders");
}
