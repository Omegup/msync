import type { Expr } from './expr'
import type { HKT, I, N, O, PRRec, RORec, RawObj, Rec, StrKey, Type, U, Undef, jsonItem, notArr } from '../../types'
import type { Field } from '../field'
import type { Exact, MapO } from '../utils/map-object'

declare const AccumulatorRaw: unique symbol
declare const Accumulator: unique symbol

export interface AccumulatorRaw<in Doc, out T, in C = unknown> extends RawObj {
  [Type](_: typeof AccumulatorRaw, source: Doc, ctx: C): readonly [typeof AccumulatorRaw, T]
}

export interface AccumulatorHKT<T, C = unknown> extends HKT<unknown> {
  readonly out: Accumulator<T, I<unknown, this>, C>
}

export type Accumulators<T, V extends object, C = unknown> = Exact<
  V,
  AccumulatorHKT<T, C>
>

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
export type Merges<V extends object> = Exact<V, FieldMergeHKT>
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
export type GroupOp<Val, T, G = T> = MergeOp<T> & {
  /** Input must be ctx-unknown (document fields only — no `$let` / `ctx` bindings). */
  group: <Doc extends O>(expr: Expr<Val, Doc>) => Accumulator<Doc, G>
  map: <D, C = unknown>(grouped: Expr<G, D, C>) => Expr<T, D, C>
}

/**
 * GroupOp bound to a concrete stats document `In` (same pattern as DeltaAccumulator).
 * `rehydrate` maps (new group id, previous group id) → previous group id.
 * `NGrp` / `OldGrp` are independent type params (not derived from `In`).
 */
export type BoundOp<
  In,
  T,
  G,
  Val,
  NGrp extends notArr,
  OldGrp extends notArr,
> = GroupOp<Val, T, G> & {
  value: Expr<Val, In>
  rehydrate: (
    newId: Expr<NGrp, In>,
    oldId: Expr<OldGrp, In>,
  ) => Expr<OldGrp, In>
}


/**
 * First-stage delta op: a `GroupOp` plus how to read `Val` from each part
 * (`old` / `deleted` live only here). Evaluated on parts with no pipeline ctx.
 */
export type DeltaAccumulator<Doc, T, G = T, Val = T> = GroupOp<Val, T, G> & {
  value: Expr<Val, Part<Doc>>
}

/**
 * Per-field delta bag. Stored `V[K]`, grouped `G[K]` (may differ), value `Val[K]` (defaults to `V`).
 */
export interface DeltaAccumulatorHKT<
  Doc,
  V extends object = object,
  G extends object = V,
  Val extends object = V,
> extends HKT<StrKey<V>> {
  readonly out: DeltaAccumulator<
    Doc,
    V[I<StrKey<V>, this>],
    G[I<StrKey<V>, this> & keyof G],
    Val[I<StrKey<V>, this> & keyof Val]
  >
}

export type DeltaAccumulators<
  Doc,
  V extends object,
  G extends object = V,
  Val extends object = V,
> = MapO<V, DeltaAccumulatorHKT<Doc, V, G, Val>>

/** GroupOp plus the stored field expression on the current stats document `In`. */
export type BoundExpr<Val, T, G, In> = GroupOp<Val, T, G> & {
  expr: Expr<T, In>
}

export interface BoundExprHKT<
  In,
  V extends object,
  G extends object,
  Val extends object,
> extends HKT<StrKey<V>> {
  readonly out: BoundExpr<
    Val[I<StrKey<V>, this> & StrKey<Val>],
    V[I<StrKey<V>, this>],
    G[I<StrKey<V>, this> & StrKey<G>],
    In
  >
}

export type BoundExprs<
  In,
  V extends object,
  G extends object,
  Val extends object,
> = MapO<V, BoundExprHKT<In, V, G, Val>>

/** Value-level op bag carried across chain steps (for `$same` / `$dict` reuse). */
export interface GroupOpHKT<
  V extends object = object,
  G extends object = V,
  Val extends object = V,
> extends HKT<StrKey<V>> {
  readonly out: GroupOp<
    Val[I<StrKey<V>, this> & StrKey<Val>],
    V[I<StrKey<V>, this>],
    G[I<StrKey<V>, this> & StrKey<G>]
  >
}

export type GroupOps<
  V extends object,
  G extends object = V,
  Val extends object = V,
> = MapO<V, GroupOpHKT<V, G, Val>>

export interface BoundOpHKT<
  In,
  V extends object,
  G extends object,
  Val extends object,
  NGrp extends notArr,
  OldGrp extends notArr,
> extends HKT<StrKey<V>> {
  readonly out: BoundOp<
    In,
    V[I<StrKey<V>, this>],
    G[I<StrKey<V>, this> & keyof G],
    Val[I<StrKey<V>, this> & keyof Val],
    NGrp,
    OldGrp
  >
}

export type BoundOps<
  In,
  V extends object,
  G extends object,
  Val extends object,
  NGrp extends notArr,
  OldGrp extends notArr,
> = MapO<V, BoundOpHKT<In, V, G, Val, NGrp, OldGrp>>
