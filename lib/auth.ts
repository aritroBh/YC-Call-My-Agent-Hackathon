import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export type AttorneyContext = {
  attorneyId: string;
  tenantId: string;
  attorneyEmail: string;
  demoMode: boolean;
};

function compareSecret(headerValue: string | null, expected: string) {
  if (!headerValue) {
    return false;
  }

  const incoming = Buffer.from(headerValue);
  const target = Buffer.from(expected);

  if (incoming.length !== target.length) {
    return false;
  }

  return timingSafeEqual(incoming, target);
}

export async function getOrCreateDemoAttorney() {
  return db.attorney.upsert({
    where: { email: env.DEFAULT_ATTORNEY_EMAIL },
    update: {
      tenantId: env.DEFAULT_TENANT_ID,
      name: "Avery Quinn",
      demoMode: true
    },
    create: {
      tenantId: env.DEFAULT_TENANT_ID,
      name: "Avery Quinn",
      email: env.DEFAULT_ATTORNEY_EMAIL,
      demoMode: true
    }
  });
}

export async function requireAttorneyContext(request?: Request): Promise<AttorneyContext> {
  const demoRequested =
    request?.headers.get("x-demo-mode") === "true" ||
    env.DEMO_MODE ||
    process.env.NODE_ENV === "test";

  if (demoRequested) {
    const attorney = await getOrCreateDemoAttorney();
    return {
      attorneyId: attorney.id,
      tenantId: attorney.tenantId,
      attorneyEmail: attorney.email,
      demoMode: true
    };
  }

  const attorneyId = request?.headers.get("x-attorney-id");
  const tenantId = request?.headers.get("x-tenant-id");

  if (!attorneyId || !tenantId) {
    throw new Error("Missing attorney scope headers.");
  }

  const attorney = await db.attorney.findFirst({
    where: {
      id: attorneyId,
      tenantId
    }
  });

  if (!attorney) {
    throw new Error("Attorney scope not found.");
  }

  return {
    attorneyId: attorney.id,
    tenantId: attorney.tenantId,
    attorneyEmail: attorney.email,
    demoMode: attorney.demoMode
  };
}

export function verifySecret(request: Request, expectedSecret: string) {
  const candidates = [
    request.headers.get("x-webhook-secret"),
    request.headers.get("x-signature"),
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null
  ];

  return candidates.some((value) => compareSecret(value, expectedSecret));
}
