'use client'

import { QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import type { ReactNode } from 'react'
import { Toaster } from '~/components/ui/sonner'
import { getQueryClient } from '~/lib'

export default function Providers({ children }: { children: ReactNode }) {
  const queryClient = getQueryClient()

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      disableTransitionOnChange
      enableSystem>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster closeButton position="bottom-right" richColors />
      </QueryClientProvider>
    </ThemeProvider>
  )
}
