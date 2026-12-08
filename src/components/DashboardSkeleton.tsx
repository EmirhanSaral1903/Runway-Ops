export function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl animate-pulse px-4 py-6 sm:px-6" aria-busy>
      <div className="h-4 w-28 rounded bg-slate-800" />
      <div className="mt-4 h-10 w-40 rounded bg-slate-800" />
      <div className="mt-3 h-5 w-72 rounded bg-slate-800/70" />
      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="h-[420px] rounded-2xl bg-slate-900 lg:col-span-2" />
        <div className="flex flex-col gap-5">
          <div className="h-56 rounded-2xl bg-slate-900" />
          <div className="h-56 rounded-2xl bg-slate-900" />
        </div>
      </div>
    </div>
  );
}
