"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Database, Search } from "lucide-react";
import type { CaseDetail } from "@/lib/types";
import { formatDateTime, highlightFactKeys } from "@/lib/ui";
import { cn } from "@/lib/utils";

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
      const response = await fetch(`/api/cases/${caseItem.id}/search?q=${encodeURIComponent(query)}`, {
        cache: "no-store"
      });
      const payload = (await response.json()) as { results: SearchResult[] };
      setResults(payload.results);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="panel-card px-6 py-6">
        <div className="flex flex-col gap-4 lg:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-3.5 h-4 w-4 text-text-subtle" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  void runSearch();
                }
              }}
              placeholder="Search transcript proof, claim number, adjuster, or provider"
              className="w-full rounded-lg border border-border bg-white px-11 py-3 text-sm text-text outline-none transition placeholder:text-text-subtle focus:border-accent"
            />
          </label>
          <button
            type="button"
            onClick={() => void runSearch()}
            className="rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
          >
            {loading ? "Searching..." : "Search proof"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-text-subtle">
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1">Moss search if available</span>
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1">DB fallback when Moss is unavailable</span>
        </div>

        {highlightedFacts.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-2">
            {highlightedFacts.slice(0, 8).map((fact) => (
              <div
                key={`${fact.transcriptId}-${fact.key}`}
                className="rounded-full border border-border bg-white px-3 py-1.5 text-xs text-text-muted"
              >
                <span className="font-medium text-text">{fact.key}</span>
                {" "}
                {fact.value}
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {results.length > 0 ? (
        <div className="panel-card px-6 py-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-text">Search hits</h2>
            <span className="text-xs text-text-subtle">{results.length} matches</span>
          </div>
          <div className="mt-4 space-y-3">
            {results.map((result) => (
              <article key={result.transcriptId} className="panel-elevated px-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-text">{result.participant}</p>
                  <p className="text-xs text-text-subtle">{formatDateTime(result.createdAt)}</p>
                </div>
                <div
                  className="mt-2 break-words text-sm leading-6 text-text-muted"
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
            <article key={transcript.id} className="panel-card overflow-hidden">
              <div className="px-5 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-text">{transcript.participant}</h3>
                    <p className="mt-1 text-sm text-text-muted">
                      {transcript.direction} call
                      {transcript.callId ? (
                        <span className="ml-2 font-mono text-xs text-text-subtle">{transcript.callId}</span>
                      ) : null}
                    </p>
                  </div>
                  <p className="text-xs text-text-subtle">{formatDateTime(transcript.createdAt)}</p>
                </div>

                {facts.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {facts.map((fact) => (
                      <div
                        key={`${transcript.id}-${fact.key}`}
                        className="rounded-full border border-info/12 bg-info-soft px-3 py-1.5 text-xs text-info"
                      >
                        {fact.key}: {fact.value}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="border-t border-border bg-surface-muted/45 px-5 py-3">
                <button
                  type="button"
                  onClick={() =>
                    setExpanded((current) => ({
                      ...current,
                      [transcript.id]: !open
                    }))
                  }
                  className="inline-flex items-center gap-2 text-sm font-medium text-text transition hover:text-accent"
                >
                  <ChevronDown className={cn("h-4 w-4 transition", open ? "rotate-180" : "")} />
                  {open ? "Hide full transcript" : "Show full transcript"}
                </button>
              </div>

              {open ? (
                <div className="border-t border-border px-5 py-5">
                  <div className="rounded-lg border border-border bg-white px-4 py-4 text-sm leading-7 text-text-muted">
                    {transcript.transcript}
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}

        {caseItem.transcripts.length === 0 ? (
          <div className="panel-card px-6 py-10 text-center">
            <Database className="mx-auto h-6 w-6 text-text-subtle" />
            <p className="mt-3 text-sm font-medium text-text">No transcript proof yet.</p>
            <p className="mt-1 text-sm text-text-muted">Carrier and provider calls will appear here once recorded.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
