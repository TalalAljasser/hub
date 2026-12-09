import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * The privacy policy, terms of use and support pages (legal/*.html), served next to the
 * app as plain pages so the App Store listing can link to them. Who runs the app and the
 * contact address come from the build's env (VITE_APP_NAME, VITE_OPERATOR_NAME,
 * VITE_SUPPORT_EMAIL, VITE_LEGAL_UPDATED), so the pages never hardcode a person.
 */
export function legalPages(env: Record<string, string>): Plugin {
  const dir = join(import.meta.dirname, '.')
  // The English pages, and their Arabic versions in ar/ (served as ar/privacy.html…).
  const files = () => [
    ...readdirSync(dir).filter((f) => f.endsWith('.html') || f.endsWith('.css')),
    ...readdirSync(join(dir, 'ar'))
      .filter((f) => f.endsWith('.html'))
      .map((f) => `ar/${f}`),
  ]
  const fill = (text: string, file: string) => {
    const name = env.VITE_APP_NAME || 'Hub'
    const ar = file.startsWith('ar/')
    const values: Record<string, string> = {
      APP_NAME: name,
      OPERATOR: env.VITE_OPERATOR_NAME || (ar ? `مطوّر ${name}` : `the developer of ${name}`),
      SUPPORT_EMAIL: env.VITE_SUPPORT_EMAIL || (ar ? 'عنوان الدعم في صفحة التطبيق على المتجر' : 'the support address in the app store listing'),
      UPDATED: env.VITE_LEGAL_UPDATED || new Date().toISOString().slice(0, 10),
    }
    return text.replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => values[key] ?? all)
  }
  let base = '/'
  return {
    name: 'legal-pages',
    configResolved(config) {
      base = config.base
    },
    // `vite dev`: serve them under the app's base path.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]
        const file = files().find((f) => path === `${base}${f}`)
        if (!file) return next()
        res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8')
        res.end(fill(readFileSync(join(dir, file), 'utf8'), file))
      })
    },
    // `vite build`: write them into dist/ beside index.html.
    generateBundle() {
      if (!env.VITE_OPERATOR_NAME || !env.VITE_SUPPORT_EMAIL) {
        this.warn('Legal pages: set VITE_OPERATOR_NAME and VITE_SUPPORT_EMAIL before publishing to the App Store.')
      }
      for (const file of files()) {
        this.emitFile({ type: 'asset', fileName: file, source: fill(readFileSync(join(dir, file), 'utf8'), file) })
      }
    },
  }
}
