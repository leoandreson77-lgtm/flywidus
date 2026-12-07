import Image from "next/image";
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
    <Link
      href="/"
      aria-label="flywidus.com Home"
      className={cn(
        "inline-flex items-center rounded-xl transition-opacity hover:opacity-95",
        light ? "bg-white px-2.5 py-1 shadow-xs ring-1 ring-white/20" : "bg-white px-1 py-0.5",
        className
      )}
    >
      <Image
        src="/flywidus-logo.png"
        alt="flywidus.com"
        width={232}
        height={60}
        priority
        className="h-8 sm:h-9 w-auto object-contain"
      />
    </Link>
  );
}

