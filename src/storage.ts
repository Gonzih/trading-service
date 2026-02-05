import fs from "fs";
import path from "path";
import type { Config } from "./config.js";
import { agentWalletsDir, walletsDir } from "./config.js";
import type { Wallet } from "./types.js";

/**
 * Filesystem-based wallet storage.
 * Each agent gets a directory, each wallet is a JSON file.
 */
export class Storage {
  constructor(private config: Config) {}

  private ensureDir(dir: string): void {
    fs.mkdirSync(dir, { recursive: true });
  }

  private walletPath(agentId: string, walletId: string): string {
    return path.join(agentWalletsDir(this.config, agentId), `${walletId}.json`);
  }

  saveWallet(wallet: Wallet): void {
    const dir = agentWalletsDir(this.config, wallet.agentId);
    this.ensureDir(dir);
    const filePath = this.walletPath(wallet.agentId, wallet.id);
    const tmp = filePath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(wallet, null, 2));
    fs.renameSync(tmp, filePath);
  }

  loadWallet(agentId: string, walletId: string): Wallet | null {
    const filePath = this.walletPath(agentId, walletId);
    if (!fs.existsSync(filePath)) return null;
    const data = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(data) as Wallet;
  }

  deleteWallet(agentId: string, walletId: string): boolean {
    const filePath = this.walletPath(agentId, walletId);
    if (!fs.existsSync(filePath)) return false;
    fs.unlinkSync(filePath);
    return true;
  }

  listWallets(agentId: string): Wallet[] {
    const dir = agentWalletsDir(this.config, agentId);
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
    return files
      .map((f) => {
        const data = fs.readFileSync(path.join(dir, f), "utf-8");
        return JSON.parse(data) as Wallet;
      })
      .filter((w) => w.status !== "revoked");
  }

  /** Find a wallet by ID across all agents (for wallet-scoped routes). */
  findWallet(walletId: string): Wallet | null {
    const base = walletsDir(this.config);
    if (!fs.existsSync(base)) return null;
    for (const agentDir of fs.readdirSync(base)) {
      const filePath = path.join(base, agentDir, `${walletId}.json`);
      if (fs.existsSync(filePath)) {
        const data = fs.readFileSync(filePath, "utf-8");
        return JSON.parse(data) as Wallet;
      }
    }
    return null;
  }

  /** Count all active wallets across all agents. */
  countWallets(): number {
    const base = walletsDir(this.config);
    if (!fs.existsSync(base)) return 0;
    let count = 0;
    for (const agentDir of fs.readdirSync(base)) {
      const dir = path.join(base, agentDir);
      const stat = fs.statSync(dir);
      if (stat.isDirectory()) {
        count += fs.readdirSync(dir).filter((f) => f.endsWith(".json")).length;
      }
    }
    return count;
  }

  /** Append an order record to the agent's order log. */
  appendOrder(
    agentId: string,
    walletId: string,
    order: Record<string, unknown>,
  ): void {
    const dir = path.join(this.config.dataDir, "orders", agentId);
    this.ensureDir(dir);
    const filePath = path.join(dir, `${walletId}.jsonl`);
    fs.appendFileSync(filePath, JSON.stringify(order) + "\n");
  }
}
