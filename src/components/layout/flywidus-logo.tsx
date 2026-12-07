import Link from "next/link";
import { cn } from "@/lib/utils";

export function FlywidusLogo({
  light = false,
  className,
}: {
  light?: boolean;
  className?: string;
}) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5 group", className)}>
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-orange-500 shadow-md shadow-blue-900/20">
        <svg
          viewBox="0 0 36 36"
          className="h-5 w-5 text-white transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M5 20.5L30.5 7.5L22 28.5L17.2 20.8L5 20.5Z"
            fill="currentColor"
            fillOpacity="0.95"
          />
          <path d="M17.2 20.8L30.5 7.5" stroke="#FDBA74" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={cn(
            "text-xl font-extrabold tracking-tight",
            light ? "text-white" : "text-slate-900"
          )}
        >
          fly<span className="text-orange-500">wid</span>us
        </span>
        <span
          className={cn(
            "text-[10px] font-semibold uppercase tracking-[0.2em]",
            light ? "text-blue-200" : "text-slate-500"
          )}
        >
          Smart Air Travel
        </span>
      </div>
    </Link>
  );
}

