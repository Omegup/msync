import { mapOnce, raceOnce, type Once } from '../once'
import type { KEYS, RaceWinner, SourceIteratorResults } from './types'

export const map = <T, K extends string & keyof T & keyof V, V>(
  x: Pick<T, K>,
  f: <P extends K>(v: Required<T>[P], k: P) => V[P],
): V => Object.fromEntries<V, 0>(Object.entries(x).map<[K, V[K]]>(([k, v]) => [k, f(v, k)]))

export const patch = <T, K extends keyof T>({ ...x }: T, k: K, v: T[K]): T => {
  delete x[k]
  return { ...x, [k]: v }
}

/**
 * Races multiple source iterators against each other, returning the first one to complete.
 *
 * This function takes an object of source iterators and creates a race condition between
 * them, and stops listening to the losers once it is over. It returns the result of the first iterator to complete,
 * along with its corresponding key from the original object.
 *
 * @param sources - An object containing source iterators, each with a pending `next`
 * @returns The first completed iterator result along with its key
 */
export const race = <W, K extends KEYS, Result, Info extends Record<K, W>>(
  sources: SourceIteratorResults<K, Result, Info>,
): Once<RaceWinner<K, Result, Info>> => {
  type Winner = RaceWinner<K, Result, Info>
  type Sources = SourceIteratorResults<K, Result, Info>
  return raceOnce(
    Object.values<Once<Winner>>(
      map<Sources, K, Record<K, Once<Winner>>>(sources, ({ next }, key) =>
        mapOnce(next, frame => ({ key, frame })),
      ),
    ),
  )
}
