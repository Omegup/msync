export type Settled<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: unknown }

/** Like a promise, but you can stop listening: `once` returns its teardown. */
export type Once<out T> = {
  readonly once: (action: (result: Settled<T>) => void) => () => void
}

export const makeOnce = <T>(start: (settle: (result: Settled<T>) => void) => void): Once<T> => {
  const listeners = new Set<() => void>()
  let settled: Settled<T> | null = null
  start(result => {
    if (settled) return
    settled = result
    for (const listener of [...listeners]) listener()
  })
  return {
    once: action => {
      const listener = () => {
        if (settled && listeners.delete(listener)) action(settled)
      }
      listeners.add(listener)
      // never call the action before `once` has returned its teardown
      if (settled) queueMicrotask(listener)
      return () => void listeners.delete(listener)
    },
  }
}

export const fromValue = <T>(value: T): Once<T> => makeOnce(settle => settle({ ok: true, value }))

export const fromPromise = <T>(promise: PromiseLike<T>): Once<T> =>
  makeOnce(settle => {
    promise.then(
      value => settle({ ok: true, value }),
      error => settle({ ok: false, error }),
    )
  })

/** Listens to `source` only while someone listens to the result. `f` runs once per listener. */
export const mapOnce = <T, U>(source: Once<T>, f: (value: T) => U): Once<U> => ({
  once: action => source.once(r => action(r.ok ? { ok: true, value: f(r.value) } : r)),
})

export const chainOnce = <T, U>(source: Once<T>, f: (value: T) => Once<U>): Once<U> =>
  makeOnce(settle => {
    source.once(r => (r.ok ? void f(r.value).once(settle) : settle(r)))
  })

/** The first to settle wins (the first in the list if several are ready), and we stop listening to the others. */
export const raceOnce = <T>(sources: readonly Once<T>[]): Once<T> =>
  makeOnce(settle => {
    if (!sources.length) return settle({ ok: false, error: new Error('no source to race') })
    const teardowns = sources.map(source =>
      source.once(result => {
        for (const teardown of teardowns) teardown()
        settle(result)
      }),
    )
  })
