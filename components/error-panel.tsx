import Link from "next/link";

/**
 * What a person sees when something breaks: what happened, what to do next, and a reference code
 * they can quote to you (the digest ties it to the server log).
 */
export function ErrorPanel({
  title,
  body,
  digest,
  onRetry,
}: {
  title: string;
  body: string;
  digest?: string;
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="mx-auto mt-10 max-w-[520px] rounded-card bg-paper p-6 text-ink shadow-[0_1px_0_#00000040]">
      <p className="stamp mb-3 text-stamp-red">Problem</p>
      <h1 className="text-[24px] font-extrabold leading-tight tracking-tight">{title}</h1>
      <p className="mt-2 text-ink-muted">{body}</p>
      {digest && (
        <p className="num mt-3 text-[12px] text-ink-muted">
          Reference: <span className="select-all">{digest}</span>
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-11 items-center justify-center rounded-card bg-stamp-in px-4 text-[15px] font-bold text-white transition-[background-color,scale] duration-150 hover:bg-[#27458a] active:scale-[0.96]"
          >
            Try Again
          </button>
        )}
        <Link
          href="/today"
          className="inline-flex min-h-11 items-center justify-center rounded-card border-2 border-ink px-4 text-[15px] font-bold text-ink transition-colors duration-150 hover:bg-ink hover:text-paper"
        >
          Go to Today
        </Link>
      </div>
    </div>
  );
}
