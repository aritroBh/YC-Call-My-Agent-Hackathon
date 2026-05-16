import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { env, getMode } from "@/lib/env";

export type AttorneyContext = {
  attorneyId: string;
  tenantId: string;
  attorneyEmail: string;
  demoMode: boolean;
};

function compareSecret(input: string | null, expected: string) {
  if (!input) {
    return false;
  }

  const left = Buffer.from(input);
  const right = Buffer.from(expected);

  if (left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}

function getCookieValue(request: Request, cookieName: string) {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(";").map((part) => part.trim());
  const prefix = `${cookieName}=`;
  const match = parts.find((part) => part.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

async function upsertAttorneyRecord(options: {
  id: string;
  email: string;
  name: string;
  demoMode: boolean;
}) {
  return db.attorney.upsert({
    where: { email: options.email },
    update: {
      tenantId: env.DEFAULT_TENANT_ID,
      name: options.name,
      demoMode: options.demoMode
    },
    create: {
      id: options.id,
      tenantId: env.DEFAULT_TENANT_ID,
      email: options.email,
      name: options.name,
      demoMode: options.demoMode
    }
  });
}

export async function getOrCreateDemoAttorney() {
  return upsertAttorneyRecord({
    id: env.DEMO_ATTORNEY_ID,
    email: env.DEMO_ATTORNEY_EMAIL,
    name: env.DEMO_ATTORNEY_NAME,
    demoMode: true
  });
}

export async function getOrCreateHackathonAttorney() {
  return upsertAttorneyRecord({
    id: env.ATTORNEY_ID,
    email: env.ATTORNEY_EMAIL,
    name: env.ATTORNEY_NAME,
    demoMode: false
  });
}

export async function requireAttorneyContext(request?: Request): Promise<AttorneyContext> {
  const mode = getMode();
  const useDemo =
    mode === "demo" &&
    (env.DEMO_MODE ||
      process.env.NODE_ENV === "test" ||
      request?.headers.get("x-demo-mode") === "true");

  if (useDemo) {
    const attorney = await getOrCreateDemoAttorney();
    return {
      attorneyId: attorney.id,
      tenantId: attorney.tenantId,
      attorneyEmail: attorney.email,
      demoMode: true
    };
  }

  if (!request) {
    throw new Error("Request required for non-demo attorney auth.");
  }

  const secret =
    request.headers.get("x-attorney-secret-key") ??
    getCookieValue(request, "ATTORNEY_SECRET_KEY") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    null;

  if (!env.ATTORNEY_SECRET_KEY || !compareSecret(secret, env.ATTORNEY_SECRET_KEY)) {
    throw new Error("Unauthorized attorney access.");
  }

  const attorney = await getOrCreateHackathonAttorney();
  return {
    attorneyId: attorney.id,
    tenantId: attorney.tenantId,
    attorneyEmail: attorney.email,
    demoMode: attorney.demoMode
  };
}

export function scopedCaseWhere(attorney: AttorneyContext, caseId?: string) {
  return {
    ...(caseId ? { id: caseId } : {}),
    tenantId: attorney.tenantId,
    attorneyId: attorney.attorneyId
  };
}

export function verifySecret(
  request: Request,
  expectedSecret: string,
  headerNames = ["x-webhook-secret", "x-signature", "authorization"]
) {
  return headerNames.some((headerName) => {
    const raw = request.headers.get(headerName);
    if (!raw) {
      return false;
    }

    const normalized =
      headerName === "authorization" ? raw.replace(/^Bearer\s+/i, "") : raw;

    return compareSecret(normalized, expectedSecret);
  });
}

export async function getWebhookAttorneyContext(): Promise<AttorneyContext> {
  const mode = getMode();
  if (mode === "demo") {
    const attorney = await getOrCreateDemoAttorney();
    return { attorneyId: attorney.id, tenantId: attorney.tenantId, attorneyEmail: attorney.email, demoMode: true };
  }
  const attorney = await getOrCreateHackathonAttorney();
  return { attorneyId: attorney.id, tenantId: attorney.tenantId, attorneyEmail: attorney.email, demoMode: attorney.demoMode };
}

export function verifyAgentPhoneSecret(request: Request) {
  if (env.DEMO_MODE) {
    return true;
  }

  const secret = env.AGENTPHONE_WEBHOOK_SECRET || env.AGENTPHONE_SECRET;
  if (!secret) return false;

  return verifySecret(request, secret, [
    "x-agentphone-secret",
    "x-webhook-secret",
    "authorization"
  ]);
}

export function verifyPaymentWebhookSecret(request: Request) {
  if (env.DEMO_MODE) {
    return true;
  }

  return env.PAYMENT_WEBHOOK_SECRET
    ? verifySecret(request, env.PAYMENT_WEBHOOK_SECRET, [
        "x-payment-signature",
        "x-signature",
        "authorization"
      ])
    : false;
}
