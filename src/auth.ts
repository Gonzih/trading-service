import type { Request, Response, NextFunction } from "express";
import type { Config } from "./config.js";
import type { VerifyResponse, SignedRequest } from "./types.js";
import { SignedRequestSchema, err } from "./types.js";

/**
 * Agent identity attached to authenticated requests.
 */
export interface AgentIdentity {
  agentId: string;
  name: string;
  kid: string;
  trustScore: number;
}

/**
 * Extended request with authenticated agent identity.
 */
export interface AuthenticatedRequest extends Request {
  agent?: AgentIdentity;
  signedPayload?: unknown;
}

/**
 * Verify a signed request against id-service /verify endpoint.
 */
export async function verifySignature(
  signedReq: SignedRequest,
  config: Config,
): Promise<VerifyResponse> {
  const payloadStr =
    typeof signedReq.payload === "string"
      ? signedReq.payload
      : JSON.stringify(signedReq.payload);

  const body = {
    payload: payloadStr,
    signature: signedReq.signature,
    kid: signedReq.kid,
    timestamp: signedReq.timestamp,
    nonce: signedReq.nonce,
  };

  const resp = await fetch(`${config.idServiceUrl}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const error = await resp.json().catch(() => ({}));
    throw new AuthError(
      (error as { error?: string }).error || "Signature verification failed",
      resp.status,
    );
  }

  const result = (await resp.json()) as { success: boolean; data: VerifyResponse };
  if (!result.success || !result.data?.verified) {
    throw new AuthError("Signature verification failed", 401);
  }

  return result.data;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

/**
 * Express middleware: authenticate requests via id-service /verify.
 * Attaches `agent` and `signedPayload` to the request.
 */
export function authenticate(config: Config) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const parsed = SignedRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json(
            err(
              "Invalid signed request envelope",
              "Wrap payload in {payload, signature, kid, timestamp, nonce}",
            ),
          );
        return;
      }

      const signed = parsed.data;
      const verified = await verifySignature(signed, config);

      req.agent = {
        agentId: verified.identity_id,
        name: verified.name,
        kid: verified.kid,
        trustScore: verified.trust_score,
      };
      req.signedPayload = signed.payload;

      next();
    } catch (e) {
      if (e instanceof AuthError) {
        res.status(e.status).json(err(e.message));
        return;
      }
      // id-service unreachable
      res
        .status(502)
        .json(
          err("Identity service unavailable", "Ensure id-service is running"),
        );
    }
  };
}
