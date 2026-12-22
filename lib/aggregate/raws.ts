import type {
  App,
  Arr,
  ConstHKT,
  HKT,
  ID,
  IdHKT,
  O,
  OPick,
  Omit,
  RORec,
  RawObj,
  Rec,
  StrKey,
  doc,
  rawItem,
} from '../../types'
import type { ExprHKT, ExprsExact } from '../expression/concat'
import { root, type Field } from '../field'
import type {
  AccumulatorHKT,
  Accumulators,
  EnvelopeId,
  Expr,
  FRawStages,
  LookupArgs,
  Query,
  RawStages,
} from '../types'
import type { Updater, UpdaterQHKT } from '../update/updater'
import { id } from '../utils/json'
import { mapExactToObject, type ExactKeys, type MapO } from '../utils/map-object'
import { asStages } from './prefix'

type s = string

/** What `$set` leaves untouched: every field it does not write. */
export type SetOut<R, VV> = O & Omit<R, StrKey<VV>>
export type SetDoc<R, VV> = SetOut<R, VV> & VV
export type SetFields<VV, R extends O, C = unknown, K extends keyof R = never> = MapO<
  VV,
  UpdaterQHKT<R, R, VV, StrKey<VV>, C, K>,
  StrKey<VV>
>

// Aggregation $set deep-merges a bare document into the current field.
// $cond: [1, value, 0] stores that document as the new value.
const replaceSetValue = (v: rawItem): rawItem => {
  if (v === null || typeof v !== 'object' || Array.isArray(v) || v instanceof Date) return v
  let only = ''
  for (const key in v) {
    if (only) return { $cond: [1, v, 0] }
    only = key
  }
  if (only.startsWith('$')) return v
  return { $cond: [1, v, 0] }
}

export const $match1 =
  <T extends O, C = unknown>(query?: Query<T, C>): FRawStages<T, T, T, C> =>
  f =>
    asStages(query ? [{ $match: query.raw(f<T>()) }] : [])

const unsafeSet1 =
  (escape: (v: rawItem) => rawItem) =>
  <Q, T extends Q & O, V extends Q & O, C = unknown>(
    updater: Updater<T, T, V, C>,
  ): FRawStages<Q, T, V, C, 1> =>
  f =>
    asStages([
      {
        $set: Object.fromEntries(
          updater.raw.map(ue =>
            ue(([k, v]) => [
              f<T>()
                .of(k.slice(1) as keyof T)
                .str(),
              escape(v.raw(f<T>()).get()),
            ]),
          ),
        ),
      },
    ])

export const unsafe$set1 = unsafeSet1(id)
export const $set1 = unsafeSet1(replaceSetValue)
export type Set1 = typeof $set1

const setId = <Q, D extends Q & O>(target: Field<D, s>, value: Expr<s, D>): RawStages<Q, D, D, unknown, 1> =>
  asStages([{ $set: { [target.str()]: value.raw(root<D>()).get() } }])

/** Write the envelope `_id`. The document is untouched, so any `Q` holds. */
export const $setEnvelopeId1 = <F extends HKT<O, O>, Q extends O, T extends Q & doc>(
  id: EnvelopeId<F>,
  value: Expr<s, App<F, T>>,
): RawStages<App<F, Q>, App<F, T>, App<F, T>, unknown, 1> => setId(id<T>(), value)

/** Write the document's own `_id`, which leaves `Q`. */
export const $setDocId1 = <F extends HKT<O, O>, T extends doc>(
  f: <X extends O>() => Field<App<F, X>, X>,
  value: Expr<s, App<F, T>>,
): RawStages<App<F, SetOut<T, ID>>, App<F, T>, App<F, T>, unknown, 1> =>
  setId(f<T>().of<T, '_id', 1>('_id'), value)

export const $project1 = <T extends O, K extends StrKey<T>>(
  projection: ExactKeys<K>,
): RawStages<OPick<T, K>, T, OPick<T, K>, unknown, 1> =>
  asStages([
    {
      $project: mapExactToObject<RORec<K, 1>, IdHKT, ConstHKT<1>>(projection, () => 1),
    },
  ])

export const $replaceWith1 =
  <T extends O, V extends O, C = unknown>(expr: Expr<V, T, C>): FRawStages<O, T, V, C, 1> =>
  f => {
    const parts = f<T>().str().split('.').filter(id)
    return asStages([
      { $replaceWith: parts.reduce((v, k) => ({ [k]: v }), expr.raw(f<T>()).get()) },
    ])
  }

export const $unwind1 =
  <T extends O, K extends s, R, Null extends null = never>(
    k: K,
    includeNull?: Null,
  ): FRawStages<O & Omit<T, K>, T & Rec<K, Arr<R>>, T & Rec<K, R | Null>> =>
  f => {
    const path = `$${f<Rec<K, Arr<R>>>().of(k).str()}`
    return asStages([
      { $unwind: includeNull === null ? { path, preserveNullAndEmptyArrays: true } : path },
    ])
  }

export const $group1 =
  <T extends O, ID, V extends O, C>(id: Expr<ID, T, C>, args: Accumulators<T, V, C>) =>
  <F extends HKT<O, O>>(
    f: <T extends O>() => Field<App<F, T>, T>,
  ): RawStages<O, App<F, T>, Rec<'_id', ID> & V, C, 1> =>
    asStages([
      {
        $group: {
          _id: id.raw(f()).get(),
          ...mapExactToObject<V, AccumulatorHKT<T, C>, ConstHKT<RawObj>>(args, v => v.raw(f<T>())),
        },
      },
    ])

export const $documents1 =
  <Q extends O, T extends Q & O, C>(docs: Expr<Arr<T>, unknown, C>) =>
  <F extends HKT<O, O>>(
    f: <T extends O>() => Field<App<F, T>, T>,
  ): RawStages<unknown, null, App<F, T>, C, 1> =>
    asStages([{ $documents: docs.raw(f<never>()).get() }])

export const rawVars = <T, Ctx, C, V extends O>(
  vars: ExprsExact<Ctx, T, C>,
  f: Field<V, T, unknown>,
) => mapExactToObject<Ctx, ExprHKT<T, C>, ConstHKT<rawItem>>(vars, v => v.raw(f).get())

export const $simpleLookup1 =
  <T extends O, U extends O, R, K extends s, Ctx, C = unknown, S = string>(
    args: LookupArgs<T, U, R, K, Ctx, C, S>,
  ): FRawStages<O & Omit<T, K>, T, T & Rec<K, Arr<U>>, C, 1> =>
  f => {
    const { coll, k, vars, fields, ...etc } = args
    const letVars = rawVars(vars, f<T>())
    return asStages([
      {
        $lookup: {
          ...(coll && { from: coll.collectionName }),
          ...(fields && {
            localField: f<T>().with(fields.local).str(),
            foreignField: root<R & O>().with(fields.foreign).str(),
          }),
          as: f<Rec<K, Arr<U>>>().of(k).str(),
          ...(Object.keys(letVars).length > 0 && { let: letVars }),
          ...etc,
        },
      },
    ])
  }
