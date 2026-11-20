import type { ConstHKT, HKT, I, IdHKT, N, O, Omit, RORec, Rec, jsonItem } from '../../../types'
import { $ifNull, eqTyped, ite } from '../../expression/logic'
import { nil } from '../../expression/val'
import { root } from '../../field'
import type { BA, Delta, Expr, FRawStages, RawStages } from '../../types'
import { set, to, type Updater, type UpdaterHKT } from '../../update/updater'
import { mapExact1, type MapOPart } from '../../utils/map-object'
import { $set1, unsafe$set1, type Set1 } from '../mongo-stages'

export interface ParDeltaHKT<K extends BA, T extends jsonItem, E> extends HKT<jsonItem> {
  readonly out: RORec<K, I<jsonItem, this>> & Delta<T> & E
}

const deltaExpr =
  <T extends jsonItem, V extends jsonItem, E>(
    expr: <K extends BA>(field: K) => Expr<V | null, Rec<K, T> & Delta<T> & E>,
  ) =>
  <K extends BA>(field: K): Expr<V | null, Delta<T> & E> => {
    type F = ParDeltaHKT<K, T, E>
    return ite<V | null, null, T, F>(
      eqTyped<null, T, F, unknown>($ifNull(root<Delta<T>>().of(field).expr(), nil), nil),
      nil,
      expr(field),
    )
  }

type Delta2<T extends jsonItem, BA2 extends string> = Delta<T> & RORec<BA2, T | null>
export const $setEach1 = <
  T extends jsonItem,
  V extends jsonItem,
  BA2 extends string,
  E = unknown,
  C = unknown,
>(
  updater: (k: BA) => Updater<Delta<T> & RORec<BA2, T | null> & E, T | N, V | null, C>,
  dict: MapOPart<RORec<BA2>, ConstHKT<BA>>,
  set1: Set1,
): FRawStages<unknown, Delta2<T, BA2> & E, Rec<BA2, V | null> & Omit<Delta<T> & E, BA2>, C, 1> => {
  type DV = RORec<BA2, V | null>
  type R = Delta<T> & RORec<BA2, T | null> & E
  return set1<unknown, R, Rec<BA2, V | null> & Omit<R, BA2>, C>(
    set<DV>()(mapExact1<BA2, ConstHKT<BA>, UpdaterHKT<R, R, DV, C, BA2>>(dict, updater)),
  )
}

export const $setEach = <
  T extends O,
  V extends jsonItem,
  BA2 extends string,
  E = unknown,
  C = unknown,
>(
  updater: (k: BA) => Updater<Delta<T> & E, T | N, V | null, C>,
  dict: MapOPart<RORec<BA2>, ConstHKT<BA>>,
  set1: Set1,
): RawStages<unknown, Delta<T> & E, Delta<T> & Rec<BA2, V | null> & Omit<E, BA2>, C, 1> =>
  $setEach1<T, V, BA2, E, C>(updater, dict, set1)<IdHKT<O>>(root) as RawStages<
    unknown,
    Delta<T> & E,
    Delta<T> & Rec<BA2, V | null> & Omit<E, BA2>,
    C,
    1
  >

const replaceWithEach1 =
  (set1: Set1) =>
  <T extends O, V extends jsonItem, E = unknown>(
    t: <K extends BA>(field: K) => Expr<V | null, Delta<T> & E>,
  ) =>
    $setEach<T, V, BA, E>(
      k => to(t(k)),
      {
        after: ['after', 'after'],
        before: ['before', 'before'],
      },
      set1,
    ) as RawStages<unknown, Delta<T> & E, Delta<V> & Omit<E, BA>>

export const $replaceWithEach1 = replaceWithEach1($set1)
export const unsafe$replaceWithEach1 = replaceWithEach1(unsafe$set1)

const replaceWithEach =
  (each1: typeof $replaceWithEach1) =>
  <T extends O, V extends jsonItem, E = unknown>(
    expr: <K extends BA>(field: K) => Expr<V | null, Rec<K, T> & Delta<T> & E>,
  ): RawStages<unknown, Delta<T> & E, Delta<V> & Omit<E, BA>> =>
    each1<T, V, E>(deltaExpr<T, V, E>(expr))

export const $replaceWithEach = replaceWithEach($replaceWithEach1)
export const unsafe$replaceWithEach = replaceWithEach(unsafe$replaceWithEach1)
