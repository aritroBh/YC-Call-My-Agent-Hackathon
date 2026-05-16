import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getAuthHeaders(): Record<string, string> {
  const key = process.env.NEXT_PUBLIC_ATTORNEY_SECRET_KEY;
  if (!key) return {};
  return { "x-attorney-secret-key": key };
}
