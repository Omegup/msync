import type { Del, Expr, Model, Query } from '../lib/types'
import type { ExactKeys } from '../lib/utils/map-object'
import type { Exclude } from './global'
import type { O, StrKey } from './json'
import type { Collection, Db, RawStage } from './mongo'

interface CommonCollection {
  readonly s: { readonly db: Db }
  collectionName: string
  namespace: string
  dbName: string
  createIndex: Collection['createIndex']
}

export interface ReadonlyCollection<out Out> extends CommonCollection {
  [RawStage](_: 2): Out
}

export interface WriteonlyCollection<in R> extends CommonCollection {
  [RawStage]: { (_: 1, x: R): unknown }
}

// RWCollection<A, A | B | C> accepts Collection<A | B>
export interface RWCollection<in R extends O, out Out extends O = R> extends CommonCollection {
  [RawStage](_: 2): Out
  [RawStage](_: 1, x: R): unknown
}

export type OPick<V, K extends StrKey<V>, E extends StrKey<V> = never> = O &
  Pick<V, E | Exclude<K, E>>
export type OPickD<V extends Model, K extends StrKey<V>> = OPick<V, K, 'deletedAt' | '_id'>

export type View<V extends Model, K extends StrKey<V>> = {
  collection: ReadonlyCollection<V | Del>
  projection: ExactKeys<K> | null
  match?: Expr<boolean, OPickD<V, K>>
  hardMatch?: Query<V>
}
