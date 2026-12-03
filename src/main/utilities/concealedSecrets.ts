import { useEffect, useSyncExternalStore } from "react"

// Whether concealed secrets are enabled, held for the session — outside
// any component, so the choice is the same wherever it is read and
// outlives every view. In memory only, never in the saved settings: a
// stored trace that concealed secrets are used would work against what
// they are for
let enabled = false

const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getEnabled = () => {
  return enabled
}

export const setConcealedSecretsEnabled = (value: boolean) => {
  if (enabled === value) {
    return
  }
  enabled = value
  for (const listener of listeners) {
    listener()
  }
}

export const useConcealedSecretsEnabled = () => {
  return useSyncExternalStore(subscribe, getEnabled)
}

// What the view showing has at stake when the feature is turned off —
// reported by the create route, the only view that holds concealed
// secrets (see src/main/routes/Create.tsx), and read by the menu toggle
// (see src/main/components/ConcealedSecrets.tsx)
export type ConcealedSecretsGuard = {
  // Drops the concealed secrets of the form, with whatever was under
  // way for them
  remove: () => void
  // Whether turning the feature off would lose concealed secrets
  wouldLose: boolean
}

let guard: null | ConcealedSecretsGuard = null

export const getConcealedSecretsGuard = () => {
  return guard
}

// Called by the create route — withdrawn when it unmounts, so turning
// the feature off elsewhere has nothing to ask about
export const useConcealedSecretsGuard = (
  wouldLose: boolean,
  remove: () => void
) => {
  useEffect(() => {
    const current: ConcealedSecretsGuard = {
      remove: remove,
      wouldLose: wouldLose,
    }
    guard = current
    return () => {
      if (guard === current) {
        guard = null
      }
    }
  }, [remove, wouldLose])
}
