"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

import { initialsFromName } from "@/lib/format";

type AvatarImageProps = Omit<ImageProps, "alt" | "onError"> & {
  alt: string;
  /** Name used for the initials shown when the image fails to load. */
  name: string;
  /** Classes for the initials block shown on failure. */
  fallbackClassName?: string;
};

export function AvatarImage({
  name,
  fallbackClassName = "q-4 flex h-full w-full items-center justify-center",
  src,
  alt,
  ...rest
}: AvatarImageProps) {
  // Store the URL that failed so a new src shows the image again without a reset effect.
  const [failedSrc, setFailedSrc] = useState<ImageProps["src"] | null>(null);
  const failed = failedSrc === src;

  if (failed) {
    return (
      <div role="img" aria-label={alt} className={fallbackClassName}>
        {initialsFromName(name)}
      </div>
    );
  }

  return <Image {...rest} src={src} alt={alt} onError={() => setFailedSrc(src)} />;
}
