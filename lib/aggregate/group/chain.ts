import type { ConstHKT, Exclude, Omit } from '../../../types'
import type { AsLiteral, O, RORec, Rec, StrKey, notArr } from '../../../types/json'
import { field, type ExprHKT, type ExprsExact } from '../../expression/concat'
import { mergeObjects } from '../../expression/array'
import { map1 } from '../../utils/json'
import { root, type Field } from '../../field'
import type { Delta, Expr, RawStages, StreamRunnerParam, TS } from '../../types'
import type {
  Accumulator,
  BoundOpHKT,
  BoundOps,
  DeltaAccumulatorsX,
  FieldMerge,
  FieldMergeHKT,
  BoundExprHKT,
  BoundExprs,
  GroupOpHKT,
  GroupOps,
  Merges,
} from '../../types/accumulator'
import {
  mapExact,
  mapExact0,
  mapExactToObject,
  mapExactToObject0,
  omitExact,
} from '../../utils/map-object'
import type { HKT, I } from '../../../types'
import { $group_, $replaceWith_ } from '../mongo-stages'
import { concatStages, link } from '../prefix'
import { mergesOf, subGroup } from './utils/sub-group'
import type { Extra, Loose, Reserved, SubMergeOut, V_Grp } from './utils/sub-merge'
import { subMerge } from './utils/sub-merge'

type Same<V extends O> = Omit<V, never>

type GI<GG> = Exclude<GG, keyof TS>
type Fields<VV, GG extends string> = Omit<VV, Reserved | GI<GG>>

/** Drop the merge fns of the reserved fields and the group key; `finish` owns those fields. */
const fieldMerges = <V extends O, GG extends string>(
  merges: Merges<V>,
  gid: AsLiteral<GI<GG>>,
): Merges<Fields<V, GG>> =>
  omitExact<V, FieldMergeHKT, Reserved | GI<GG>>(
    merges,
    (k): k is StrKey<Fields<V, GG>> =>
      k !== '_id' && k !== 'touchedAt' && k !== 'deletedAt' && k !== gid,
  )

/** Copy the grouped fields and name the group key `gid`. `_id` is not kept. */
const copyWithGroupId = <
  V extends O,
  Grp,
  GID extends string,
  FD extends O,
  D extends Rec<'_id', Grp> & FD,
>(
  gid: AsLiteral<GID>,
  fields: ExprsExact<V, FD>,
): Expr<Rec<GID, Grp> & V, D> =>
  mergeObjects<O<V>, Rec<GID, Grp>, D>(
    field<V, FD>(fields),
    field<RORec<GID, Grp>, D>(map1(gid, root<D>().of('_id').expr())),
  )

const groupDoc = <D, Grp, S extends object>(
  id: Expr<Grp, D>,
  fields: ExprsExact<S, D>,
): Expr<Rec<'_id', Grp> & O<S>, D> =>
  mergeObjects<Rec<'_id', Grp>, O<S>, D>(
    field<RORec<'_id', Grp>, D>({ _id: ['_id', id] }),
    field<S, D>(fields),
  )

interface GroupAccHKT<In, V extends O, G extends object> extends HKT<StrKey<V>> {
  readonly out: Accumulator<In, G[I<StrKey<V>, this> & keyof G]>
}

interface MapFnHKT<V extends O, G extends object> extends HKT<StrKey<V>> {
  readonly out: <D, C = unknown>(
    grouped: Expr<G[I<StrKey<V>, this> & keyof G], D, C>,
  ) => Expr<V[I<StrKey<V>, this>], D, C>
}

interface StoredExprHKT<Row, V extends O> extends HKT<StrKey<V>> {
  readonly out: Expr<V[I<StrKey<V>, this>], Row>
}

/** One $group over a stats doc, then each field's map to the stored value. */
const statsGroup = <
  In extends O,
  Grp extends notArr,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
  OldGrp extends notArr,
>(
  id: Expr<Grp, In>,
  args: BoundOps<In, V, G, Val, Grp, OldGrp>,
): RawStages<unknown, In, Rec<'_id', Grp> & O<V>> => {
  type Grouped = O<{ [K in keyof V & string]: G[K & keyof G] }>
  type Row = Rec<'_id', Grp> & Grouped
  type Mapped = Rec<'_id', Grp> & O<V>
  const row = root<Row>()
  const groupedFields = root<Grouped>()
  const grouped = $group_<Grouped>()(
    id,
    mapExact0<V, BoundOpHKT<In, V, G, Val, Grp, OldGrp>, GroupAccHKT<In, V, G>>(args, d =>
      d.group(d.value),
    ),
  )
  const maps = mapExactToObject0<V, BoundOpHKT<In, V, G, Val, Grp, OldGrp>, MapFnHKT<V, G>>(
    args,
    d => d.map,
  )
  const stored = mapExact0<V, BoundOpHKT<In, V, G, Val, Grp, OldGrp>, StoredExprHKT<Row, V>>(
    args,
    (_d, k) => maps[k](groupedFields.of(k).expr()),
  )
  return link<In, unknown>()
    .with<unknown, Row>(grouped)
    .with<unknown, Mapped>(
      $replaceWith_<Row, Mapped>(
        groupDoc<Row, Grp, V>(row.of<RORec<'_id', Grp>, '_id'>('_id').expr(), stored),
      ),
    ).stages
}

/**
 * Several group steps, then one merge.
 * First step uses delta accumulators on parts; later `.group` steps use stats ops.
 */
export type GroupChain<
  T extends O,
  Grp extends notArr,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
> = {
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V>
  merges: Merges<V>
  /** Previous step's value-level ops (reuse via `$same` / `$dict`). */
  ops: GroupOps<V, G, Val>
  /**
   * Regroup. Exact `BoundOps` via `map1` — same shape as `$groupChain` (pin `NV`/`NG`/`NVal`
   * like `$groupChain<…, Spend0>` when inference cannot).
   */
  group<
    NGrp extends notArr,
    NV extends O,
    NG extends Record<StrKey<NV>, unknown>,
    NVal extends Record<StrKey<NV>, unknown>,
  >(
    nextId: <In>(id: Field<In, Grp>) => Expr<NGrp, In>,
    fields: <In>(
      prev: BoundExprs<In, StrKey<V>, Same<V>, G, Val>,
      id: Field<In, Grp>,
    ) => BoundOps<In, NV, NG, NVal, NGrp, Grp>,
  ): GroupChain<T, NGrp, O<NV>, NG, NVal>
  /** Apply a terminal (e.g. `mergeId(out, extra)`). */
  then<R>(f: (chain: GroupChain<T, Grp, V, G, Val>) => R): R
}

export const finish = <
  T extends O,
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, VV, GG> = Loose<Grp, VV, GG>,
>(
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & Fields<VV, GG>>,
  merges: Merges<Fields<VV, GG>>,
  out: SubMergeOut<Grp, VV, GG, EE, Out>,
  gid: AsLiteral<GI<GG>>,
  extra: ExprsExact<Extra<EE, VV, GG>, V_Grp<VV, GG, Grp>>,
  idPrefix = '',
): StreamRunnerParam<Delta<T>, 'out'> => {
  type MF = Fields<VV, GG>
  type Doc = Rec<'_id', Grp> & MF
  const projection = $replaceWith_<Doc, Rec<GI<GG>, Grp> & MF>(
    copyWithGroupId<MF, Grp, GI<GG>, O<MF>, Doc>(
      gid,
      mapExact<MF, FieldMergeHKT, ExprHKT<O<MF>>>(
        merges,
        <P extends StrKey<MF>>(_merge: FieldMerge<MF[P]>, k: P) => root<O<MF>>().of(k).expr(),
      ),
    ),
  )
  return {
    raw: (first: boolean) =>
      link<Delta<T>>()
        .with<unknown, Doc>(stages)
        .with<unknown, Rec<GI<GG>, Grp> & MF>(projection)
        .with<unknown, 'out'>(
          subMerge<Grp, VV, GG, EE, Out>(merges, out, gid, extra, idPrefix, first),
        ).stages,
    teardown: c =>
      c<Out, 'updateMany'>({
        collection: out.into,
        method: 'updateMany',
        params: [
          out.teardownMatch ?? {},
          [
            {
              $unset: Object.keys({
                ...mapExactToObject<Extra<EE, VV, GG>, ExprHKT<V_Grp<VV, GG, Grp>>, ConstHKT<1>>(
                  extra,
                  () => 1,
                ),
                ...mapExactToObject<MF, FieldMergeHKT, ConstHKT<1>>(merges, () => 1),
              }),
            },
            ...(out.whenNotMatched === 'insert'
              ? out.teardownMatch
                ? []
                : [{ $set: { deletedAt: '$$NOW', touchedAt: '$$CLUSTER_TIME' } }]
              : []),
          ],
        ],
      }),
  }
}

const prevExprs = <
  In extends O & V,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
>(
  ops: GroupOps<V, G, Val>,
): BoundExprs<In, StrKey<V>, Same<V>, G, Val> =>
  mapExact0<V, GroupOpHKT<V, G, Val>, BoundExprHKT<In, StrKey<V>, Same<V>, G, Val>>(
    ops,
    (op, k) => ({
      ...op,
      expr: root<In & Rec<typeof k, V[typeof k]>>().of(k).expr(),
    }),
  )

const groupChain = <
  T extends O,
  Grp extends notArr,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
>(
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V>,
  ops: GroupOps<V, G, Val>,
): GroupChain<T, Grp, V, G, Val> => {
  const self: GroupChain<T, Grp, V, G, Val> = {
    stages,
    merges: mergesOf<V, G, Val>(ops),
    ops,
    group<
      NGrp extends notArr,
      NV extends O,
      NG extends Record<StrKey<NV>, unknown>,
      NVal extends Record<StrKey<NV>, unknown>,
    >(
      nextId: <In>(id: Field<In, Grp>) => Expr<NGrp, In>,
      fields: <In>(
        prev: BoundExprs<In, StrKey<V>, Same<V>, G, Val>,
        id: Field<In, Grp>,
      ) => BoundOps<In, NV, NG, NVal, NGrp, Grp>,
    ) {
      type In = Rec<'_id', Grp> & V
      const idField = root<In>().of('_id')
      const bound = fields(prevExprs<In, V, G, Val>(ops), idField)
      return groupChain<T, NGrp, O<NV>, NG, NVal>(
        concatStages(stages, statsGroup<In, NGrp, NV, NG, NVal, Grp>(nextId(idField), bound)),
        bound,
      )
    },
    then<R>(f: (chain: GroupChain<T, Grp, V, G, Val>) => R) {
      return f(self)
    },
  }
  return self
}

/** One group over source parts. `$sum` and `$pushDict` are this shape. */
export const $groupChain = <
  T extends O,
  Grp extends notArr,
  V extends O,
  G extends Record<StrKey<V>, unknown>,
  Val extends Record<StrKey<V>, unknown>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulatorsX<T, StrKey<V>, Same<V>, G, Val>,
): GroupChain<T, Grp, O<V>, G, Val> => groupChain(subGroup<T, Grp, V, G, Val>(id, args), args)

/** Curried terminal for `.then(mergeId(out, extra))`. */
export const mergeId =
  <
    Grp extends notArr,
    V extends O,
    EE = {},
    Out extends Loose<Grp, V, '_id'> = Loose<Grp, V, '_id'>,
  >(
    out: Extract<SubMergeOut<Grp, V, '_id', EE, Out>, { whenNotMatched: 'fail' }>['into'],
    extra: ExprsExact<Extra<EE, V, '_id'>, V_Grp<V, '_id', Grp>>,
  ) =>
  <T extends O, G extends Record<StrKey<V>, unknown>, Val extends Record<StrKey<V>, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val>,
  ) =>
    finish<T, Grp, V, '_id', EE, Out>(
      chain.stages,
      fieldMerges<V, '_id'>(chain.merges, '_id'),
      { into: out, whenNotMatched: 'fail' },
      '_id',
      extra,
    )

/** Curried terminal for `.then(mergeGroup(out, extra))`. */
export const mergeGroup =
  <
    Grp extends notArr,
    V extends O,
    EE = {},
    Out extends Loose<Grp, V, '_grp'> = Loose<Grp, V, '_grp'>,
  >(
    out: Extract<SubMergeOut<Grp, V, '_grp', EE, Out>, { whenNotMatched: 'insert' }>['into'],
    extra: ExprsExact<Extra<EE, V, '_grp'>, V_Grp<V, '_grp', Grp>>,
    idPrefix = '',
  ) =>
  <T extends O, G extends Record<StrKey<V>, unknown>, Val extends Record<StrKey<V>, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val>,
  ) =>
    finish<T, Grp, V, '_grp', EE, Out>(
      chain.stages,
      fieldMerges<V, '_grp'>(chain.merges, '_grp'),
      { into: out, whenNotMatched: 'insert' },
      '_grp',
      extra,
      idPrefix,
    )

/** Curried terminal for `.then(mergeInto(out, gid, extra))`. */
export const mergeInto =
  <
    Grp extends notArr,
    V extends O,
    GG extends string,
    EE = {},
    Out extends Loose<Grp, V, GG> = Loose<Grp, V, GG>,
  >(
    out: SubMergeOut<Grp, V, GG, EE, Out>,
    gid: AsLiteral<GI<GG>>,
    extra: ExprsExact<Extra<EE, V, GG>, V_Grp<V, GG, Grp>>,
    idPrefix = '',
  ) =>
  <T extends O, G extends Record<StrKey<V>, unknown>, Val extends Record<StrKey<V>, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val>,
  ) =>
    finish<T, Grp, V, GG, EE, Out>(
      chain.stages,
      fieldMerges<V, GG>(chain.merges, gid),
      out,
      gid,
      extra,
      idPrefix,
    )

export const asGroupChain = groupChain
