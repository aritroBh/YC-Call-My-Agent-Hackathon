type MockPortalPageProps = {
  searchParams: Record<string, string | string[] | undefined>;
};

function readValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default function MockPortalPage({ searchParams }: MockPortalPageProps) {
  const submitted = readValue(searchParams.submitted) === "1";
  const caseId = readValue(searchParams.caseId);
  const carrier = readValue(searchParams.carrier);
  const clientName = readValue(searchParams.clientName);
  const claimNumber = readValue(searchParams.claimNumber);
  const notes = readValue(searchParams.notes);

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-14 text-slate-100">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl shadow-slate-950/40">
        <p className="text-xs uppercase tracking-[0.35em] text-emerald-300">Mock Portal</p>
        <h1 className="mt-3 text-3xl font-semibold">Carrier Claim Intake Sandbox</h1>
        <p className="mt-3 max-w-2xl text-sm text-slate-300">
          Safe sponsor-verification surface. No real carrier traffic. Browser Use Cloud may fill this form and submit proof artifacts.
        </p>

        {submitted ? (
          <section className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
            <p className="text-sm font-medium text-emerald-200">Mock carrier portal submission received</p>
            <p className="mt-2 text-sm text-emerald-100/90">Case {caseId || "unknown"} recorded for demo verification.</p>
          </section>
        ) : null}

        <form className="mt-8 grid gap-5" method="GET">
          <input type="hidden" name="submitted" value="1" />
          <label className="grid gap-2">
            <span className="text-sm text-slate-300">Case ID</span>
            <input
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
              name="caseId"
              defaultValue={caseId}
            />
          </label>
          <label className="grid gap-2">
            <span className="text-sm text-slate-300">Carrier</span>
            <input
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
              name="carrier"
              defaultValue={carrier}
            />
          </label>
          <label className="grid gap-2">
            <span className="text-sm text-slate-300">Client Name</span>
            <input
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
              name="clientName"
              defaultValue={clientName}
            />
          </label>
          <label className="grid gap-2">
            <span className="text-sm text-slate-300">Claim Number</span>
            <input
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
              name="claimNumber"
              defaultValue={claimNumber}
            />
          </label>
          <label className="grid gap-2">
            <span className="text-sm text-slate-300">Notes</span>
            <textarea
              className="min-h-32 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-slate-100 outline-none"
              name="notes"
              defaultValue={notes}
            />
          </label>
          <button
            className="inline-flex w-fit rounded-full bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300"
            type="submit"
          >
            Submit Mock Claim
          </button>
        </form>
      </div>
    </main>
  );
}
