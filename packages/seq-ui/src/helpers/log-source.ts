import type { RouteLocationNormalizedLoaded } from 'vue-router'

// Vue Router does not automatically carry an optional path parameter
// across sibling routes. Preserve the source without copying search state.
export function logSource(route: Pick<RouteLocationNormalizedLoaded, 'params' | 'query'>) {
  const { datasource } = route.params
  const { env } = route.query
  return {
    params: typeof datasource === 'string' && datasource ? { datasource } : {},
    query: { env: typeof env === 'string' && env ? env : undefined },
  }
}
