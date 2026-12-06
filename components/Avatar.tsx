"use client";
// A person's face or initials (06 § Orbit view, #27). The box has a fixed size set by the
// caller's className and the initials are always laid out underneath, so a photo that loads,
// fails or never arrives can't shift the layout: on error the <img> is removed and the
// initials show through. Always a circle, so photos and initials crop the same everywhere.
import { useState, type ReactNode } from "react";
import { initials } from "@/lib/client/orbit";

type Props = {
  name: string;
  photoUrl?: string;
  className: string;          // size, shape, colours and font for the initials
  children?: ReactNode;       // replaces the initials (e.g. the "known" check), still under the photo
  showPhoto?: boolean;        // false keeps the initials/children on top (e.g. a known chip)
};

export function Avatar({ name, photoUrl, className, children, showPhoto = true }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const photo = showPhoto && photoUrl && failed !== photoUrl ? photoUrl : undefined;
  return (
    <span aria-hidden data-avatar={photo ? "photo" : "initials"}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}>
      {children ?? initials(name)}
      {photo && (
        // A plain <img>: next/image would proxy third-party faces through our server.
        <img src={photo} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
          onError={() => setFailed(photo)}
          className="absolute inset-0 h-full w-full object-cover" />
      )}
    </span>
  );
}
