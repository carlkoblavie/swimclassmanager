import path from 'node:path'
import { fileURLToPath } from 'node:url'
import edge from 'edge.js'
import vite from '@adonisjs/vite/services/main'
import type { EnvironmentModuleNode } from 'vite'

/**
 * Development only: `<link rel="modulepreload">` tags for every module the page statically
 * imports, read from the Vite dev server's module graph.
 *
 * In dev, Vite serves each module on its own, so the browser only finds a module's imports
 * after downloading it, and the page module only after app.tsx has run. On a slow link that
 * chain is a dozen round trips. Listing the whole graph up front lets the browser fetch it all
 * at once. Production pages get nothing: they load the build's bundled chunks.
 */
function viteEnvUrl(root: string) {
  const file = fileURLToPath(import.meta.resolve('vite/dist/client/env.mjs'))
  const relative = path.relative(root, file)
  return relative.startsWith('..') ? `/@fs${file}` : `/${relative.split(path.sep).join('/')}`
}

edge.global('devModulePreloads', (component: string) => {
  const server = vite.getDevServer()
  if (!server) {
    return ''
  }
  const graph = server.environments.client.moduleGraph
  // The Vite client comes first in the page and runs before the app, so its one import,
  // env.mjs, would otherwise cost a round trip of its own. Vite serves it by this URL.
  const urls = new Set<string>([viteEnvUrl(server.config.root)])
  const visit = (node: EnvironmentModuleNode | undefined) => {
    if (!node) {
      return
    }
    for (const imported of node.importedModules) {
      // app.tsx's lazy glob imports every page; only the one being shown is needed now.
      if (!imported.url || urls.has(imported.url) || imported.url.startsWith('/inertia/pages/')) {
        continue
      }
      urls.add(imported.url)
      visit(imported)
    }
  }
  for (const root of ['/inertia/app.tsx', `/inertia/pages/${component}.tsx`]) {
    const node = graph.urlToModuleMap.get(root)
    if (node && !urls.has(root)) {
      urls.add(root)
      visit(node)
    }
  }
  return [...urls].map((url) => `<link rel="modulepreload" href="${url}" />`).join('\n')
})
