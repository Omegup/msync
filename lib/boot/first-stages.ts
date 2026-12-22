import type { Exclude, N, O, RORec, StrKey, Timestamp, View } from '../../types'
import { driver } from '../driver'
import type { ConstHKT, IdHKT } from '../../types/hkt'
import { $match_, $project_ } from '../aggregate/mongo-stages'
import { link, type Concat } from '../aggregate/prefix'
import { root } from '../field'
import { $eq, $exists, $gtTs } from '../predicate'
import { $expr } from '../predicate/$expr'
import { $and } from '../query/logic'
import type { Query } from '../types'
import type { D, Del, Model, RawStages } from '../types/stream'
import { mapExactToObject, spread } from '../utils/map-object'
import type { Allowed, AllowedPick } from './boot-utils'

export const previous = (ts: Timestamp) => new (driver().Timestamp)({ t: ts.high - 60, i: 0 })

export const getFirstStages = <V extends Model, KK extends StrKey<V>>(
  view: View<V, Allowed<KK>>,
  needs: Partial<Record<KK, 0 | 1>>,
) => {
  type K = Allowed<KK>
  type WithDel = 'deletedAt' | '_id' | Exclude<K, 'deletedAt' | '_id'>

  const { projection, hardMatch: pre, match } = view
  const projectInput = projection && $project_<V, WithDel>(
    spread<RORec<K, 1>, RORec<'deletedAt' | '_id', 1>, IdHKT>(projection, {
      deletedAt: ['deletedAt', 1],
      _id: ['_id', 1],
    }),
  )

  const removeNotYetSynchronizedFields: null | readonly Query<V>[] = projection && Object.values(
    mapExactToObject<RORec<K, 1>, IdHKT, ConstHKT<Query<V> | null>>(projection, (_, k) =>
      (needs[k] ?? k.startsWith('_')) ? root<V>().of(k).has($exists(true)) : null,
    ),
  )
  const hardMatch = removeNotYetSynchronizedFields ? $and(pre, ...removeNotYetSynchronizedFields) : pre
  const firstStages = (
    lastTS: { ts: Timestamp } | null,
    keepNulls = false,
  ): Concat<V | O | Del, Del | V, AllowedPick<V, KK>, unknown> => {
    const hardQuery = $and(
      lastTS
        ? root<Model>().of('touchedAt').has($gtTs(previous(lastTS.ts)))
        : root<D>().of('deletedAt').has($eq<Date | N>(null)),
      lastTS ? null : match && $expr(match),
      keepNulls ? pre : hardMatch,
    )
    const ln = link<V | Del>()
      .with($match_(hardQuery) as RawStages<O, V | Del, V>)
    return (projectInput ? ln.with(projectInput) : ln)
  }
  return { firstStages, hardMatch }
}

