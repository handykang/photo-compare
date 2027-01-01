export type WorkspaceModule = typeof import('./workspace.tsx')

let loading: Promise<WorkspaceModule> | null = null

export function loadWorkspace(): Promise<WorkspaceModule> {
  loading ??= import('./workspace.tsx').catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
