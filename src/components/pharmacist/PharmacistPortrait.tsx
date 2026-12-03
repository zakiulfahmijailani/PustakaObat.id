'use client'

import { useState } from 'react'
import Image from 'next/image'

function getInitials(name: string) {
  const clean = name
    .replace(/^apt\.\s+/i, '')
    .replace(/,.*/, '')
    .trim()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (!parts.length) return 'AP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function PharmacistPortrait({
  src,
  alt,
  displayName,
  credit,
  creditUrl,
}: {
  src: string | null
  alt: string
  displayName: string
  credit: string | null
  creditUrl: string | null
}) {
  const [failed, setFailed] = useState(false)
  const initials = getInitials(displayName)

  return (
    <figure className="w-44 shrink-0 sm:w-48">
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-border bg-surface-2">
        {src && !failed ? (
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(max-width: 640px) 176px, 192px"
            priority
            onError={() => setFailed(true)}
            className="object-cover object-top"
          />
        ) : (
          <div
            role="img"
            aria-label={alt}
            className="flex h-full w-full flex-col items-center justify-center bg-primary/10 px-4 text-center text-primary"
          >
            <span className="font-serif text-4xl font-bold tracking-tight">{initials}</span>
            <span className="mt-2 text-xs font-medium text-text-muted">Potret profil tidak tersedia</span>
          </div>
        )}
      </div>
      {credit && (
        <figcaption className="mt-2.5 text-xs text-text-muted">
          {creditUrl ? (
            <a
              href={creditUrl}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-border underline-offset-4 hover:text-primary hover:decoration-primary"
            >
              {credit}
            </a>
          ) : (
            credit
          )}
        </figcaption>
      )}
    </figure>
  )
}
