import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto mt-16 max-w-[520px] rounded-card bg-paper p-6 text-ink shadow-[0_1px_0_#00000040]">
      <p className="stamp mb-3 text-stamp-red">404</p>
      <h1 className="text-[24px] font-extrabold leading-tight tracking-tight">That page doesn’t exist</h1>
      <p className="mt-2 text-ink-muted">The link may be old or mistyped. Your schedule is one click away.</p>
      <Link
        href="/today"
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-card bg-stamp-in px-4 text-[15px] font-bold text-white transition-[background-color,scale] duration-150 hover:bg-[#27458a] active:scale-[0.96]"
      >
        Go to Today
      </Link>
    </main>
  );
}
