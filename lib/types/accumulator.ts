import type { Expr } from './expr'
import type {
  HKT,
  I,
  N,
  O,
  PRRec,
  RORec,
  RawObj,
  Rec,
  StrKey,
  Type,
  U,
  Undef,
  jsonItem,
  notArr,
} from '../../types'
import type { Field } from '../field'
import type { Exact, Exist, MapK, MapO } from '../utils/map-object'

declare const AccumulatorRaw: unique symbol
declare const Accumulator: unique symbol

export interface AccumulatorRaw<in Doc, out T, in C = unknown> extends RawObj {
  [Type](_: typeof AccumulatorRaw, source: Doc, ctx: C): readonly [typeof AccumulatorRaw, T]
}

export interface AccumulatorHKT<T, C = unknown> extends HKT<unknown> {
  readonly out: Accumulator<T, I<unknown, this>, C>
}

export type Accumulators<
  T,
  V extends object,
  C = unknown,
  K extends StrKey<V> = StrKey<V>,
> = Exact<V, AccumulatorHKT<T, C>, K>

export type AccumulatorsRoot<Acc extends Accumulators<never, PRRec<string, jsonItem>, never>> =
  Acc extends Accumulators<infer T extends O, PRRec<string, jsonItem>, never> ? T : never

export type Accumulator<in Doc, out T, in Ctx = unknown> = {
  [Type]?(_: typeof Accumulator): typeof Accumulator
  raw: {
    <DeltaD extends O, I extends U>(
      f: Field<DeltaD, Doc | Undef<I>>,
    ): AccumulatorRaw<T | I, DeltaD, Ctx>
  }
}
export type Part<Doc> = Rec<'v', Doc> & RORec<'old', boolean> & { readonly deleted?: true | N }

export type FieldMerge<in out T> = <D, C = unknown>(
  a: Expr<T | N, D, C>,
  b: Expr<T, D, C>,
) => Expr<T, D, C>

export interface FieldMergeHKT extends HKT<unknown> {
  readonly out: FieldMerge<I<unknown, this>>
}

/** Merge fns accumulated across group steps. Keys are stored fields. */
export type Merges<V extends object, K extends StrKey<V> = StrKey<V>> = Exact<
  V,
  FieldMergeHKT,
  K
>
export type MergeOp<T> = {
  /** Input must be ctx-unknown (document fields only — no `$let` / `ctx` bindings). */
  merge: FieldMerge<T>
  /** True when a stored value should be dropped from a dict (e.g. sum→0, dict→{}). */
  empty: <D, C = unknown>(v: Expr<T, D, C>) => Expr<boolean, D, C>
}

/**
 * Value-level group op: aggregates `Val` expressions in any document context.
 * `T` is stored/merged; `G` is what `$group` produces (`map` turns `G` into `T`).
 */
export type GroupOp<Val, T, G> = MergeOp<T> & {
  /** Input must be ctx-unknown (document fields only — no `$let` / `ctx` bindings). */
  group: <Doc extends O>(expr: Expr<Val, Doc>) => Accumulator<Doc, G>
  map: <D, C>(grouped: Expr<G, D, C>) => Expr<T, D, C>
}

/**
 * GroupOp bound to a concrete stats document `In` (same pattern as DeltaAccumulator).
 * `rehydrate` maps (new group id, previous group id) → previous group id.
 * `NGrp` / `OldGrp` are independent type params (not derived from `In`).
 */
export type BoundOp<In, T, G, Val, NGrp extends notArr, OldGrp extends notArr> = GroupOp<
  Val,
  T,
  G
> & {
  value: Expr<Val, In>
  rehydrate: (newId: Expr<NGrp, In>, oldId: Expr<OldGrp, In>) => Expr<OldGrp, In>
}

/**
 * Unpacked first-stage delta op (new chain API): a `GroupOp` plus how to read `Val`
 * from each part (`old` / `deleted` live only here). Evaluated on parts with no pipeline ctx.
 * `T` is stored, `G` is what `$group` produces, `Val` is the per-part value.
 */
export type DeltaAccumulatorX<Doc, T, G, Val> = GroupOp<Val, T, G> & {
  value: Expr<Val, Part<Doc>>
}

/** The hidden `G` / `Val` of one packed delta accumulator. */
export type GVal = { readonly g: unknown; readonly val: unknown }

export interface DeltaAccumulatorXHKT<Doc, T> extends HKT<GVal> {
  readonly out: DeltaAccumulatorX<Doc, T, I<GVal, this>['g'], I<GVal, this>['val']>
}

/** Packed delta op (legacy API): `G` / `Val` are hidden, only `T` shows. */
export type DeltaAccumulator<Doc, T> = Exist<GVal, DeltaAccumulatorXHKT<Doc, T>>

export interface DeltaAccumulatorHKT<Doc, V extends object> extends HKT<StrKey<V>> {
  readonly out: DeltaAccumulator<Doc, V[I<StrKey<V>, this>]>
}

/** Packed per-field delta bag (legacy API). */
export type DeltaAccumulators<
  Doc,
  V extends object,
  K extends StrKey<V> = StrKey<V>,
> = MapO<V, DeltaAccumulatorHKT<Doc, V>, K>

/** Unpacked per-field delta bag (chain API): stored `V`, grouped `G`, value `Val`. */
export interface DeltaAccumulatorsXHKT<
  Doc,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> extends HKT<K> {
  readonly out: DeltaAccumulatorX<Doc, V[I<K, this>], G[I<K, this>], Val[I<K, this>]>
}

export type DeltaAccumulatorsX<
  Doc,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> = MapK<K, DeltaAccumulatorsXHKT<Doc, K, V, G, Val>>

/** GroupOp plus the stored field expression on the current stats document `In`. */
export type BoundExpr<Val, T, G, In> = GroupOp<Val, T, G> & {
  expr: Expr<T, In>
}

export interface BoundExprHKT<
  In,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> extends HKT<K> {
  readonly out: BoundExpr<Val[I<K, this>], V[I<K, this>], G[I<K, this>], In>
}

export type BoundExprs<
  In,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> = MapK<K, BoundExprHKT<In, K, V, G, Val>>

/** Value-level op bag carried across chain steps (for `$same` / `$dict` reuse). */
export interface GroupOpHKT<
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> extends HKT<K> {
  readonly out: GroupOp<Val[I<K, this>], V[I<K, this>], G[I<K, this>]>
}

export type GroupOps<
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
> = MapK<K, GroupOpHKT<K, V, G, Val>>

export interface BoundOpHKT<
  In,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
  NGrp extends notArr,
  OldGrp extends notArr,
> extends HKT<K> {
  readonly out: BoundOp<In, V[I<K, this>], G[I<K, this>], Val[I<K, this>], NGrp, OldGrp>
}

export type BoundOps<
  In,
  K extends string,
  V extends Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
  NGrp extends notArr,
  OldGrp extends notArr,
> = MapK<K, BoundOpHKT<In, K, V, G, Val, NGrp, OldGrp>>
