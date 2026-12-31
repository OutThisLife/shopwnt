import { cn } from '~/lib/utils'

export const THUMB =
  'bg-muted relative aspect-3/4 w-[66px] shrink-0 self-start overflow-hidden rounded-md after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-black/10 after:ring-inset dark:after:ring-white/10'

export const Thumb = ({ src, dim = false }: { src: string; dim?: boolean }) =>
  src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      className={cn('size-full object-cover', dim && 'opacity-40')}
      decoding="async"
      loading="lazy"
      src={src}
    />
  ) : null
