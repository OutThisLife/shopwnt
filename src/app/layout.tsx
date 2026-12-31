import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import { Suspense, type ReactNode } from 'react'
import { Toolbar } from '~/components'
import { BrandHealthcheck } from '~/components/brand-health'
import { ClientChrome } from '~/components/client-chrome'
import { ScrollTop } from '~/components/scroll-top'
import { ThemeHotkey } from '~/components/theme-hotkey'
import { UrlSync } from '~/components/url-sync'
import { cn } from '~/lib/utils'
import './globals.css'
import Providers from './providers'

const sans = Geist({
  subsets: ['latin'],
  variable: '--font-app-sans',
  display: 'swap'
})
export const metadata: Metadata = {
  title: {
    default: 'shopwnt',
    template: '%s · shopwnt'
  },
  description: 'Track fresh arrivals across your favorite shops.',
  applicationName: 'shopwnt'
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fdfcfd' },
    { media: '(prefers-color-scheme: dark)', color: '#181418' }
  ]
}

export default function RootLayout({ children }: { children?: ReactNode }) {
  return (
    <html className={sans.variable} lang="en" suppressHydrationWarning>
      <head>
        <link crossOrigin="" href="https://cdn.shopify.com" rel="preconnect" />
      </head>
      <body
        className={cn(
          'bg-background text-foreground min-h-dvh font-sans antialiased'
        )}>
        <Providers>
          <Suspense fallback={null}>
            <UrlSync />
            <BrandHealthcheck />
          </Suspense>

          <Toolbar />

          <main className="px-[12px] pt-[4px] pb-24">{children}</main>

          <ClientChrome />
          <ThemeHotkey />
          <ScrollTop />
        </Providers>
      </body>
    </html>
  )
}
