import { describe, it, expect } from "vitest";
import { loadConfig, walletsDir, agentWalletsDir, ordersDir } from "../src/config.js";

describe("Config", () => {
  it("loads default config", () => {
    const config = loadConfig();
    expect(config.port).toBe(8083);
    expect(config.host).toBe("0.0.0.0");
    expect(config.idServiceUrl).toBe("http://localhost:8080");
    expect(config.dataDir).toBe("./data");
    expect(config.maxExchangesPerAgent).toBe(5);
    expect(config.defaultRateLimit).toBe(60);
  });

  it("computes path helpers", () => {
    const config = loadConfig();
    config.dataDir = "/tmp/test-data";

    expect(walletsDir(config)).toBe("/tmp/test-data/wallets");
    expect(agentWalletsDir(config, "agent-1")).toBe(
      "/tmp/test-data/wallets/agent-1",
    );
    expect(ordersDir(config)).toBe("/tmp/test-data/orders");
  });
});
