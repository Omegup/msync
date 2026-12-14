import type { App, Dict, HKT, I, IdHKT, Omit, RORec, StrKey } from '../../types'
import { id } from './json'

export type ExactPart<T, F extends HKT<T[StrKey<T>]>> = MapOPart<T, MappedHKT<T, F>>

export type ExactPart1<T, F extends HKT<StrKey<T>>> = {
  readonly [K in StrKey<T>]: App<F, K>
}

type s = string

export type ExactKeys<K extends string> = Exact<RORec<K, 1>, IdHKT>

export type MapO<T, F extends HKT<K>, K extends StrKey<T> = StrKey<T>> = MapK<K, F>

export type MapK<K extends s, F extends HKT<K>> = MapKPart<K, F> & {
  readonly [P: string]: readonly [K, unknown]
}

export type MapOPart<T, F extends HKT<K>, K extends keyof T = StrKey<T>> = MapKPart<K, F>
export type MapKPart<K extends PropertyKey, F extends HKT<K>> = {
  readonly [P in K]: readonly [P, App<F, P>]
}
export type MapKPart1<T, F extends HKT<K>, K extends StrKey<T> = StrKey<T>> = {
  readonly [P in K]: App<F, P>
}

export type Exact<T, F extends HKT<T[StrKey<T>]>> = MapO<T, MappedHKT<T, F>>

export interface MappedHKT<T, F extends HKT<T[StrKey<T>]>> extends HKT<StrKey<T>> {
  readonly out: App<F, T[I<StrKey<T>, this>]>
}

export const mapExactToObject0 = <
  T,
  F extends HKT<K>,
  G extends HKT<K>,
  K extends StrKey<T> = StrKey<T>,
>(
  x: MapO<T, F, K>,
  f: <P extends K>(v: App<F, P>, k: P) => App<G, P>,
): MapKPart1<T, G, K> => {
  const filter = <T extends Dict<{ 0: unknown }>, V extends T>(x: readonly Entry<T>[]) =>
    x.filter((x): x is Entry<V> => x[0] === x[1][0])
  const matched = filter<MapO<T, F, K>, MapOPart<T, F, K>>(Object.entries(x))
  return Object.fromEntries<MapKPart1<T, G, K>, 0>(
    matched.map<K, MapOPart<T, F, K>, MapKPart1<T, G, K>, 2>(([k, v]) => [k, f(v[1], k)]),
  )
}

export const mapExactToObject1 = <K extends string, F extends HKT<K>, G extends HKT<K>>(
  x: MapK<K, F>,
  f: <P extends K>(v: App<F, P>, k: P) => App<G, P>,
): MapKPart1<RORec<K>, G> => mapExactToObject0<RORec<K>, F, G>(x, f)

export interface WithKey1<K extends string, G extends HKT<K>> extends HKT<K> {
  readonly out: readonly [I<K, this>, App<G, I<K, this>>]
}

export const mapExact0 = <T, F extends HKT<StrKey<T>>, G extends HKT<StrKey<T>>>(
  x: MapO<T, F>,
  f: <P extends StrKey<T>>(v: App<F, P>, k: P) => App<G, P>,
): MapO<T, G> => mapExactToObject0<T, F, WithKey1<StrKey<T>, G>>(x, (v, k) => [k, f(v, k)])

export const mapExact1 = <K extends s, F extends HKT<K>, G extends HKT<K>>(
  x: MapK<K, F>,
  f: <P extends K>(v: App<F, P>, k: P) => App<G, P>,
): MapK<K, G> => mapExactToObject1<K, F, WithKey1<K, G>>(x, (v, k) => [k, f(v, k)])

export const mapExactToObject = <T, F extends HKT<T[StrKey<T>]>, G extends HKT<StrKey<T>>>(
  x: Exact<T, F>,
  f: <P extends StrKey<T>>(v: App<F, T[P]>, k: P) => App<G, P>,
): ExactPart1<T, G> => mapExactToObject0<T, MappedHKT<T, F>, G>(x, f)

interface WithKey<T, G extends HKT<T[StrKey<T>]>> extends HKT<StrKey<T>> {
  readonly out: readonly [I<StrKey<T>, this>, App<G, T[I<StrKey<T>, this>]>]
}

export const mapExact = <T, F extends HKT<T[StrKey<T>]>, G extends HKT<T[StrKey<T>]>>(
  x: Exact<T, F>,
  f: <P extends StrKey<T>>(v: App<F, T[P]>, k: P) => App<G, T[P]>,
): Exact<T, G> => mapExactToObject<T, F, WithKey<T, G>>(x, (v, k) => [k, f(v, k)])

type Dom<T, V> = HKT<T[StrKey<T>] | V[StrKey<V>]>
export const spread = <
  T,
  V,
  F extends Dom<T, V>,
  EK extends symbol = never,
  EE = unknown,
  No extends keyof V = never,
>(
  a: Exact<Omit<T, No>, F>,
  b: Exact<V, F>,
) => ({ ...a, ...mapExact(b, id) }) as Exact<V & Omit<T, keyof V> & Record<EK, EE>, F>

export interface MergeHKT<
  T,
  V,
  F1 extends HKT<StrKey<Omit<T, No>>>,
  F2 extends HKT<StrKey<V>>,
  No extends keyof V = never,
> extends HKT<StrKey<V & Omit<T, No>>> {
  readonly out: I<StrKey<V & Omit<T, No>>, this> extends StrKey<V>
    ? App<F2, I<StrKey<V>, this>>
    : App<F1, I<StrKey<Omit<T, No>>, this>>
}

export const spread0 = <
  T,
  V,
  F1 extends HKT<StrKey<Omit<T, No>>>,
  F2 extends HKT<StrKey<V>>,
  E = unknown,
  No extends keyof V = never,
>(
  a: MapO<Omit<T, No>, F1>,
  b: MapO<V, F2>,
) =>
  ({ ...a, ...mapExact0(b, id) }) as MapO<
    V & Omit<T, No> & Pick<E, symbol & keyof E>,
    MergeHKT<T, V, F1, F2, No>
  >

export const omitExact = <T, F extends HKT<T[StrKey<T>]>, X extends PropertyKey>(
  x: Exact<T, F>,
  isKept: (k: StrKey<T>) => k is StrKey<Omit<T, X>>,
): Exact<Omit<T, X>, F> => {
  type Kept = StrKey<Omit<T, X>>
  type All = MapOPart<T, MappedHKT<T, F>>
  type Out = MapKPart1<Omit<T, X>, WithKey1<Kept, MappedHKT<Omit<T, X>, F>>>
  const matching = <A extends Dict<{ 0: unknown }>, B extends A>(e: readonly Entry<A>[]) =>
    e.filter((x): x is Entry<B> => x[0] === x[1][0])
  const keeping = <A, K extends keyof A, KK extends K>(
    e: readonly Entry<A, K>[],
    keep: (k: string & K) => k is string & KK,
  ) => e.filter((x): x is Entry<A, KK> => keep(x[0]))
  const kept = keeping<All, StrKey<T>, Kept>(matching<Exact<T, F>, All>(Object.entries(x)), isKept)
  const out: Out = Object.fromEntries<Out, 0>(kept.map<Kept, All, Out, 2>(([k, v]) => [k, v]))
  return out
}

type Exist<Dom, F extends HKT<Dom>> = <R>(consume: <X extends Dom>(x: App<F, X>) => R) => R
interface ExistHKT<K extends s, Dom extends Record<K, unknown>, F extends { [P in K]: HKT<Dom[P]> }>
  extends HKT<K> {
  readonly out: Exist<Dom[I<K, this>], F[I<K, this>]>
}
interface MapKFHKT<K extends s, X extends Record<K, unknown>, F extends { [P in K]: HKT<X[P]> }>
  extends HKT<K> {
  readonly out: App<F[I<K, this>], X[I<K, this>]>
}

interface MapKHKT<K extends s, Dom extends Record<K, unknown>, F extends { [P in K]: HKT<Dom[P]> }>
  extends HKT<Dom> {
  readonly out: MapK<K, MapKFHKT<K, I<Dom, this>, F>>
}
export const mergeExists =
  <K extends s, Dom extends Record<K, unknown>, F extends { [P in K]: HKT<Dom[P]> }>(
    exists: MapK<K, ExistHKT<K, Dom, F>>,
  ): Exist<Dom, MapKHKT<K, Dom, F>> =>
  consume => {
    return consume(
      mapExact1<K, ExistHKT<K, Dom, F>, MapKFHKT<K, Dom, F>>(
        exists,
        <P extends K>(v: Exist<Dom[P], F[P]>): App<F[P], Dom[P]> => v(x => x),
      ),
    )
  }
