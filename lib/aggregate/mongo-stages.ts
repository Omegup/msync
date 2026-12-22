import type { Arr, IdHKT, O, Omit, Rec } from '../../types'
import { root } from '../field'
import type { Accumulators, Expr, LookupArgs, Query, RawStages } from '../types'
import { set, type Updater } from '../update/updater'
import {
  $documents1,
  $group1,
  $match1,
  $project1,
  $replaceWith1,
  $set1,
  $simpleLookup1,
  $unwind1,
  unsafe$set1,
  type SetDoc,
  type SetFields,
  type SetOut,
} from './raws'
export * from './raws'

type s = string

export const $match_ = <T extends O, C = unknown>(
  query?: Query<T, C>,
): RawStages<O<T>, T, T, C> => $match1(query)<IdHKT<O>>(root)

export const unsafe$set_ = <Q, T extends Q & O, V extends Q & O, C = unknown>(
  updater: Updater<T, T, V, C>,
): RawStages<O<Q>, T, V, C, 1> => unsafe$set1<Q, T, V, C>(updater)<IdHKT<O>>(root)

export const $set_ =
  <VV>() =>
  <R extends O, C = unknown, K extends keyof R = never>(
    fields: SetFields<VV, R, C, K>,
  ): RawStages<SetOut<R, VV>, R, SetDoc<R, VV>, C, 1> =>
    $set1<SetOut<R, VV>, R, SetDoc<R, VV>, C>(set<VV>()<R, R, C, K>(fields))<IdHKT<O>>(root)

export const $replaceWith_ = <T extends O, V extends O, C = unknown>(
  expr: Expr<V, T, C>,
): RawStages<O, T, V, C, 1> => $replaceWith1(expr)<IdHKT<O>>(root)

export const $unwind_ = <T extends O, K extends s, U, Null extends null = never>(
  k: K,
  includeNull?: Null,
): RawStages<O & Omit<T, K>, T & Rec<K, Arr<U>>, T & Rec<K, Null | U>> =>
  $unwind1<T, K, U, Null>(k, includeNull)<IdHKT<O>>(root)

export const $group_ =
  <V extends O>() =>
  <ID, T extends O, C = unknown>(
    id: Expr<ID, T, C>,
    args: Accumulators<T, V, C>,
  ): RawStages<O, T, Rec<'_id', ID> & V, C, 1> =>
    $group1<T, ID, V, C>(id, args)<IdHKT<O>>(root)

export const $documents_ = <T extends O, C>(docs: Expr<Arr<T>, unknown, C>) =>
  $documents1(docs)<IdHKT<O>>(root)

export const $project_ = $project1

export const $simpleLookup_ = <
  T extends O,
  U extends O,
  R,
  K extends s,
  Ctx,
  C = unknown,
  S = string,
>(
  args: LookupArgs<T, U, R, K, Ctx, C, S>,
): RawStages<O & Omit<T, K>, T, T & Rec<K, Arr<U>>, C, 1> => $simpleLookup1(args)<IdHKT<O>>(root)
