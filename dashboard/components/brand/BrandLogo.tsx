import Image from 'next/image'

export type BrandLogoVariant = 'full' | 'icon'
/** `auto` suit le thème clair ou sombre de l'interface. */
export type BrandLogoTone = 'on-dark' | 'on-light' | 'auto'

/** SVG issus de `docs/marque`. */
const LOGO_PATHS: Record<Exclude<BrandLogoTone, 'auto'>, Record<BrandLogoVariant, string>> = {
  'on-dark': {
    full: '/images/logos/timegate-logo-blanc.svg',
    icon: '/images/logos/timegate-symbole-blanc.svg',
  },
  'on-light': {
    full: '/images/logos/timegate-logo-couleur.svg',
    icon: '/images/logos/timegate-symbole-couleur.svg',
  },
}

type BrandLogoProps = {
  variant?: BrandLogoVariant
  tone?: BrandLogoTone
  className?: string
  priority?: boolean
}

export default function BrandLogo({
  variant = 'full',
  tone = 'on-dark',
  className = '',
  priority = false,
}: BrandLogoProps) {
  if (tone === 'auto') {
    return (
      <>
        <BrandLogo variant={variant} tone="on-light" className={`dark:hidden ${className}`} priority={priority} />
        <BrandLogo variant={variant} tone="on-dark" className={`hidden dark:block ${className}`} priority={priority} />
      </>
    )
  }

  const src = LOGO_PATHS[tone][variant]
  const width = variant === 'full' ? 240 : 56
  const height = variant === 'full' ? 54 : 56

  return (
    <Image
      src={src}
      alt="TimeGate"
      width={width}
      height={height}
      priority={priority}
      unoptimized
      className={`object-contain ${variant === 'full' ? 'h-auto w-auto' : ''} ${className}`}
    />
  )
}
