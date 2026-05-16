"use client";

import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  Mail,
  PhoneCall,
  RefreshCcw
} from "lucide-react";
import type { CaseTask } from "@/lib/types";
import {
  formatDateTime,
  getAgentStepLabel,
  getAgentTypeLabel,
  summarizeFactValue
} from "@/lib/ui";
import { StatusBadge } from "@/components/StatusBadge";

type ProofField = {
  label: string;
  value: string;
};

function getCardCopy(task: CaseTask) {
  if (task.type === "INSURANCE_CARRIER") {
    return {
      title: "Insurance claim opened",
      subtitle: "Source: Twilio call + transcript",
      icon: PhoneCall
    };
  }

  if (task.type === "MEDICAL_RECORDS") {
    return {
      title: task.status === "MANUAL_NEEDED" ? "Records follow-up required" : "Records request sent",
      subtitle: "Source: provider outreach + case log",
      icon: FileText
    };
  }

  if (task.type === "CLIENT_COMMS") {
    return {
      title: "Client update sent",
      subtitle: "Source: client communication log",
      icon: Mail
    };
  }

  return {
    title: getAgentTypeLabel(task.type),
    subtitle: "Source: case workflow",
    icon: FileText
  };
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getProofFields(task: CaseTask): ProofField[] {
  const facts = asRecord(task.extractedFacts);

  if (task.type === "INSURANCE_CARRIER") {
    return [
      { label: "Claim number", value: summarizeFactValue(facts.claimNumber) },
      { label: "Adjuster", value: summarizeFactValue(facts.adjusterName) },
      { label: "Direct line", value: summarizeFactValue(facts.adjusterPhone) },
      { label: "Confidence", value: facts.confidence ? `${String(facts.confidence)}%` : "Pending" },
      {
        label: "Needs review",
        value: task.requiresReview || facts.needsReview === true ? "Yes" : "No"
      }
    ];
  }

  if (task.type === "MEDICAL_RECORDS") {
    return [
      { label: "Provider", value: summarizeFactValue(facts.providerName ?? task.title) },
      { label: "ETA", value: summarizeFactValue(facts.eta) },
      { label: "Request status", value: summarizeFactValue(facts.requestStatus) },
      {
        label: "Needs review",
        value:
          task.requiresReview || facts.needsManualFollowup === true ? "Yes" : "No"
      }
    ];
  }

  if (task.type === "CLIENT_COMMS") {
    return [
      { label: "Reason", value: summarizeFactValue(facts.reason) },
      { label: "SMS", value: summarizeFactValue(facts.sms) },
      { label: "Email", value: summarizeFactValue(facts.email) },
      { label: "Needs review", value: task.requiresReview ? "Yes" : "No" }
    ];
  }

  return Object.entries(facts)
    .slice(0, 5)
    .map(([key, value]) => ({
      label: key.replace(/([A-Z])/g, " $1").replaceAll("_", " ").trim(),
      value: summarizeFactValue(value)
    }));
}

function compactId(label: string, value?: unknown) {
  if (typeof value !== "string" || value.length === 0) {
    return null;
  }

  const shortValue = value.length > 20 ? `${value.slice(0, 18)}...` : value;
  return `${label}: ${shortValue}`;
}

function getProofFooter(task: CaseTask) {
  const metadata = asRecord(task.metadata);

  return [
    compactId("callSid", metadata.callSid ?? task.callId),
    compactId("transcript", metadata.transcriptId),
    compactId("webhook", metadata.webhookId),
    compactId("task", task.id)
  ].filter((item): item is string => Boolean(item));
}

export function AgentCard({
  task,
  transcriptPreview,
  onRetry,
  onOpenTranscript
}: {
  task: CaseTask;
  transcriptPreview?: string | null;
  onRetry?: () => void;
  onOpenTranscript?: () => void;
}) {
  const running = task.status === "RUNNING";
  const failed = task.status === "FAILED" || task.status === "MANUAL_NEEDED";
  const proofFields = getProofFields(task);
  const footerItems = getProofFooter(task);
  const copy = getCardCopy(task);
  const Icon = copy.icon;

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="panel-card overflow-hidden"
    >
      <div className="px-5 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent/12 bg-accent-soft text-accent">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-subtle">
                {getAgentTypeLabel(task.type)}
              </p>
              <h3 className="mt-1 text-base font-semibold text-text">{copy.title}</h3>
              <p className="mt-1 text-sm text-text-muted">{copy.subtitle}</p>
            </div>
          </div>
          <StatusBadge status={task.status} pulse={running} />
        </div>

        {running ? (
          <div className="mt-4 rounded-lg border border-info/15 bg-info-soft px-4 py-3 text-sm text-info">
            <p className="font-medium">{getAgentStepLabel(task.type)}</p>
            {transcriptPreview ? <p className="mt-2 text-info/80">{transcriptPreview}</p> : null}
          </div>
        ) : null}

        {proofFields.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {proofFields.map((field) => (
              <div key={`${task.id}-${field.label}`} className="panel-elevated px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-subtle">
                  {field.label}
                </p>
                <p className="mt-2 break-words text-sm leading-6 text-text">{field.value}</p>
              </div>
            ))}
          </div>
        ) : null}

        {!running && transcriptPreview ? (
          <div className="mt-4 rounded-lg border border-border bg-surface-muted/65 px-4 py-3 text-sm leading-6 text-text-muted">
            {transcriptPreview}
          </div>
        ) : null}

        {failed ? (
          <div className="mt-4 rounded-lg border border-danger/15 bg-danger-soft px-4 py-3 text-sm text-danger">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">Attorney review required</p>
                <p className="mt-1 leading-6">
                  {task.lastError ?? "Proof needs manual follow-up before the review packet can move forward."}
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {(footerItems.length > 0 || onOpenTranscript || onRetry || task.completedAt) ? (
        <div className="border-t border-border bg-surface-muted/45 px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {footerItems.map((item) => (
                <span key={item} className="text-[10px] text-text-subtle">
                  <span className="font-mono">{item}</span>
                </span>
              ))}
              {task.completedAt ? (
                <span className="text-[10px] text-text-subtle">
                  Completed {formatDateTime(task.completedAt)}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-4">
              {onOpenTranscript ? (
                <button
                  type="button"
                  onClick={onOpenTranscript}
                  className="inline-flex items-center gap-1 text-sm font-medium text-accent transition hover:opacity-80"
                >
                  View proof
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              ) : null}
              {failed && onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 text-sm font-medium text-danger transition hover:opacity-80"
                >
                  <RefreshCcw className="h-3.5 w-3.5" />
                  Retry
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </motion.article>
  );
}
