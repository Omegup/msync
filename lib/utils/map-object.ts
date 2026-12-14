import type { App, Dict, HKT, I, IdHKT, Omit, RORec, StrKey } from '../../types'
import { id } from './json'

export type ExactPart<T, F extends HKT<T[StrKey<T>]>> = MapOPart<T, MappedHKT<T, F>>

export type ExactPart1<T, F extends HKT<K>, K extends StrKey<T> = StrKey<T>> = {
  readonly [P in K]: App<F, P>
}

type s = string

export type ExactKeys<K extends string> = Exact<RORec<K, 1>, IdHKT>

export type MapO<T, F extends HKT<K>, K extends StrKey<T> = StrKey<T>> = MapOPart<T, F, K> & {
  readonly [P: string]: readonly [K, unknown]
}

export type MapK<K extends s, F extends HKT<K>> = MapO<RORec<K>, F>

/** Homomorphic over `T` (keeps optional keys). */
export type MapOPart<T, F extends HKT<K>, K extends keyof T = StrKey<T>> = {
  readonly [P in K]: readonly [P, App<F, P & string>]
}
export type MapKPart<K extends PropertyKey, F extends HKT<K>> = {
  readonly [P in K]: readonly [P, App<F, P>]
}
export type MapKPart1<T, F extends HKT<K>, K extends StrKey<T> = StrKey<T>> = {
  readonly [P in K]: App<F, P>
}

export type Exact<T, F extends HKT<T[StrKey<T>]>, K extends StrKey<T> = StrKey<T>> = MapO<
  T,
  MappedHKT<T, F>,
  K
>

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

export const mapExact0 = <
  T,
  F extends HKT<K>,
  G extends HKT<K>,
  K extends StrKey<T> = StrKey<T>,
>(
  x: MapO<T, F, K>,
  f: <P extends K>(v: App<F, P>, k: P) => App<G, P>,
): MapO<T, G, K> => mapExactToObject0<T, F, WithKey1<K, G>, K>(x, (v, k) => [k, f(v, k)])

export const mapExact1 = <K extends s, F extends HKT<K>, G extends HKT<K>>(
  x: MapK<K, F>,
  f: <P extends K>(v: App<F, P>, k: P) => App<G, P>,
): MapK<K, G> => mapExactToObject1<K, F, WithKey1<K, G>>(x, (v, k) => [k, f(v, k)])

export const mapExactToObject = <
  T,
  F extends HKT<T[StrKey<T>]>,
  G extends HKT<K>,
  K extends StrKey<T> = StrKey<T>,
>(
  x: Exact<T, F, K>,
  f: <P extends K>(v: App<F, T[P]>, k: P) => App<G, P>,
): ExactPart1<T, G, K> => mapExactToObject0<T, MappedHKT<T, F>, G, K>(x, f)

interface WithKey<T, G extends HKT<T[StrKey<T>]>, K extends StrKey<T> = StrKey<T>> extends HKT<K> {
  readonly out: readonly [I<K, this>, App<G, T[I<K, this>]>]
}

export const mapExact = <
  T,
  F extends HKT<T[StrKey<T>]>,
  G extends HKT<T[StrKey<T>]>,
  K extends StrKey<T> = StrKey<T>,
>(
  x: Exact<T, F, K>,
  f: <P extends K>(v: App<F, T[P]>, k: P) => App<G, T[P]>,
): Exact<T, G, K> => mapExactToObject<T, F, WithKey<T, G, K>, K>(x, (v, k) => [k, f(v, k)])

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

export const omitExact = <
  T,
  F extends HKT<T[StrKey<T>]>,
  X extends PropertyKey,
  K extends StrKey<T> = StrKey<T>,
  KK extends K & StrKey<Omit<T, X>> = K & StrKey<Omit<T, X>>,
>(
  x: Exact<T, F, K>,
  isKept: (k: K) => k is KK,
): Exact<Omit<T, X>, F, KK> => {
  type All = MapOPart<T, MappedHKT<T, F>, K>
  type Out = MapKPart1<Omit<T, X>, WithKey1<KK, MappedHKT<Omit<T, X>, F>>, KK>
  const matching = <A extends Dict<{ 0: unknown }>, B extends A>(e: readonly Entry<A>[]) =>
    e.filter((x): x is Entry<B> => x[0] === x[1][0])
  const keeping = <A, P extends keyof A, PP extends P>(
    e: readonly Entry<A, P>[],
    keep: (k: string & P) => k is string & PP,
  ) => e.filter((x): x is Entry<A, PP> => keep(x[0]))
  const kept = keeping<All, K, KK>(matching<Exact<T, F, K>, All>(Object.entries(x)), isKept)
  const out: Out = Object.fromEntries<Out, 0>(kept.map<KK, All, Out, 2>(([k, v]) => [k, v]))
  return out
}

export type Exist<Dom, F extends HKT<Dom>> = <R>(consume: <X extends Dom>(x: App<F, X>) => R) => R
interface ExistHKT<K extends s, Dom extends Record<K, unknown>, F extends { [P in K]: HKT<Dom[P]> }>
  extends HKT<K> {
  readonly out: Exist<Dom[I<K, this>], F[I<K, this>]>
}
export interface MapKFHKT<K extends s, X extends Record<K, unknown>, F extends { [P in K]: HKT<X[P]> }>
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
