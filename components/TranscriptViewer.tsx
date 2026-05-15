"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Database, Search, Sparkles } from "lucide-react";
import type { CaseDetail } from "@/lib/types";
import { formatDateTime, formatElapsed, highlightFactKeys } from "@/lib/ui";

type SearchResult = {
  transcriptId: string;
  snippet: string;
  highlightedSnippet?: string;
  participant: string;
  createdAt: string;
  score: number;
};

export function TranscriptViewer({
  caseItem
}: {
  caseItem: CaseDetail;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const highlightedFacts = useMemo(
    () =>
      caseItem.transcripts.flatMap((transcript) =>
        highlightFactKeys(transcript.extractedData).map((fact) => ({
          ...fact,
          transcriptId: transcript.id
        }))
      ),
    [caseItem.transcripts]
  );

  async function runSearch() {
    if (!query.trim()) {
      setResults([]);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(
        `/api/cases/${caseItem.id}/search?q=${encodeURIComponent(query)}`,
        {
          cache: "no-store"
        }
      );
      const payload = (await response.json()) as { results: SearchResult[] };
      setResults(payload.results);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="panel-card p-5">
        <div className="flex flex-col gap-3 lg:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-4 h-4 w-4 text-[var(--text-faint)]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  void runSearch();
                }
              }}
              placeholder="Search transcripts..."
              className="w-full rounded-2xl border border-[var(--border)] bg-[var(--bg-input)] px-11 py-3 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-faint)] focus:border-[var(--accent)]"
            />
          </label>
          <button
            type="button"
            onClick={() => void runSearch()}
            className="rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Sparkles className="h-3 w-3 text-[var(--text-faint)]" />
          <span className="text-[10px] uppercase tracking-[0.15em] text-[var(--text-faint)]">
            Moss search
          </span>
          <span className="text-[var(--text-faint)]">·</span>
          <Database className="h-3 w-3 text-[var(--text-faint)]" />
          <span className="text-[10px] uppercase tracking-[0.15em] text-[var(--text-faint)]">
            DB fallback
          </span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {highlightedFacts.slice(0, 8).map((fact) => (
            <div
              key={`${fact.transcriptId}-${fact.key}`}
              className="rounded-full border border-white/8 bg-white/4 px-3 py-2 text-xs text-[var(--text-muted)]"
            >
              <span className="font-semibold text-[var(--text-primary)]">{fact.key}</span>
              {" "}
              {fact.value}
            </div>
          ))}
        </div>
      </div>

      {results.length > 0 ? (
        <div className="panel-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Search hits</h2>
            <span className="text-xs text-[var(--text-faint)]">{results.length} matches</span>
          </div>
          <div className="mt-4 space-y-3">
            {results.map((result) => (
              <article key={result.transcriptId} className="panel-elevated p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{result.participant}</p>
                  <p className="text-xs text-[var(--text-faint)]">{formatDateTime(result.createdAt)}</p>
                </div>
                <div
                  className="mt-2 break-words text-sm leading-6 text-[var(--text-muted)]"
                  dangerouslySetInnerHTML={{
                    __html: result.highlightedSnippet ?? result.snippet
                  }}
                />
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {caseItem.transcripts.map((transcript) => {
          const open = expanded[transcript.id] ?? false;
          const facts = highlightFactKeys(transcript.extractedData);
          return (
            <article key={transcript.id} className="panel-card overflow-hidden p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-[var(--text-primary)]">
                    {transcript.participant}
                  </h3>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    {transcript.direction} | {formatElapsed(transcript.createdAt, transcript.createdAt)} | {transcript.durationSeconds}s
                    {transcript.callId ? <span className="ml-2 font-mono text-xs text-[var(--text-faint)]">ID: {transcript.callId}</span> : null}
                  </p>
                </div>
                <p className="text-xs text-[var(--text-faint)]">{formatDateTime(transcript.createdAt)}</p>
              </div>

              {facts.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {facts.map((fact) => (
                    <div
                      key={`${transcript.id}-${fact.key}`}
                      className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-100"
                    >
                      {fact.key}: {fact.value}
                    </div>
                  ))}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() =>
                  setExpanded((current) => ({
                    ...current,
                    [transcript.id]: !open
                  }))
                }
                className="mt-4 inline-flex items-center gap-2 text-sm text-[var(--text-primary)] hover:text-white"
              >
                <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
                {open ? "Hide full transcript" : "Show full transcript"}
              </button>

              {open ? (
                <div className="mt-4 panel-elevated whitespace-pre-wrap p-4 text-sm leading-7 text-[var(--text-muted)]">
                  {transcript.transcript}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
