import Image from "next/image";

import { cn } from "@/lib/utils";

const SRC = {
  /** Navy wordmark. The page background is paper (#f3efe6). */
  "on-light": "/brand/reloquay-logo-full.png",
  /** White wordmark, for a dark sidebar, header, or menu. */
  "on-dark": "/brand/reloquay-logo-full-light-text.png",
} as const;

export function BrandLogo({
  tone,
  className,
  priority = false,
}: {
  tone: keyof typeof SRC;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={SRC[tone]}
      alt="ReloQuay"
      width={1084}
      height={312}
      priority={priority}
      sizes="180px"
      className={cn("w-auto max-w-full bg-transparent", className)}
    />
  );
}
