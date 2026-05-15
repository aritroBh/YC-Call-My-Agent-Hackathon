"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { CaseDetail } from "@/lib/types";

type SearchResult = {
  transcriptId: string;
  snippet: string;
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

  const highlighted = useMemo(() => caseItem.transcripts[0]?.extractedData ?? {}, [caseItem]);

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
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
        <div className="flex flex-col gap-3 md:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-faint)]" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search transcripts via Moss"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] py-3 pl-10 pr-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-faint)] focus:border-[var(--accent)]"
            />
          </label>
          <button
            type="button"
            onClick={runSearch}
            className="rounded-md bg-[var(--accent)] px-4 py-3 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {Object.entries(highlighted).map(([key, value]) => (
            <div
              key={key}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
            >
              <div className="text-[10px] uppercase tracking-[0.18em] text-[var(--text-faint)]">
                {key}
              </div>
              <div className="mt-1 text-sm text-[var(--text-primary)]">{String(value)}</div>
            </div>
          ))}
        </div>
      </div>

      {results.length > 0 ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4">
          <div className="text-sm font-semibold text-[var(--text-primary)]">Search results</div>
          <div className="mt-4 space-y-3">
            {results.map((result) => (
              <div
                key={result.transcriptId}
                className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3"
              >
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {result.participant}
                </div>
                <div className="mt-1 text-sm text-[var(--text-muted)]">{result.snippet}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {caseItem.transcripts.map((transcript) => (
          <div
            key={transcript.id}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {transcript.participant}
              </div>
              <div className="text-xs text-[var(--text-faint)]">
                {transcript.durationSeconds}s
              </div>
            </div>
            <div className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[var(--text-muted)]">
              {transcript.transcript}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
