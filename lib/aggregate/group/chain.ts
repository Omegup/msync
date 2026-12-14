import type { ConstHKT, Exclude, IdHKT, Omit } from '../../../types'
import type { AsLiteral, O, RORec, Rec, StrKey, notArr } from '../../../types/json'
import { field, type ExprHKT, type ExprsExact } from '../../expression/concat'
import { mergeObjects } from '../../expression/array'
import { map1 } from '../../utils/json'
import { root, type Field } from '../../field'
import type { Delta, Expr, RawStages, StreamRunnerParam, TS } from '../../types'
import type {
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
  mapExact1,
  mapExactToObject,
  mapExactToObject1,
  omitExact,
} from '../../utils/map-object'
import { $group_, $replaceWith_ } from '../mongo-stages'
import { concatStages, link } from '../prefix'
import {
  groupDoc,
  mergesOf,
  subGroup,
  type GroupAccHKT,
  type MapFnHKT,
  type StoredExprHKT,
} from './utils/sub-group'
import type { Extra, Loose, Reserved, SubMergeOut, V_Grp } from './utils/sub-merge'
import { subMerge } from './utils/sub-merge'

type GI<GG> = Exclude<GG, keyof TS>
type Fields<VV, GG extends string> = Omit<VV, Reserved | GI<GG>>

/** Drop the merge fns of the reserved fields and the group key; `finish` owns those fields. */
const fieldMerges = <V extends O, GG extends string, K extends StrKey<V> = StrKey<V>>(
  merges: Merges<V, K>,
  gid: AsLiteral<GI<GG>>,
): Merges<Fields<V, GG>, K & StrKey<Fields<V, GG>>> =>
  omitExact<V, FieldMergeHKT, Reserved | GI<GG>, K, K & StrKey<Fields<V, GG>>>(
    merges,
    (k): k is K & StrKey<Fields<V, GG>> =>
      k !== '_id' && k !== 'touchedAt' && k !== 'deletedAt' && k !== gid,
  )

/** Copy the grouped fields and name the group key `gid`. `_id` is not kept. */
const copyWithGroupId = <
  V extends O,
  Grp,
  GID extends string,
  FD extends O,
  D extends Rec<'_id', Grp> & FD,
  K extends StrKey<V> = StrKey<V>,
>(
  gid: AsLiteral<GID>,
  fields: ExprsExact<V, FD, unknown, IdHKT, K>,
): Expr<Rec<GID, Grp> & V, D> =>
  mergeObjects<O<V>, Rec<GID, Grp>, D>(
    field<V, FD, unknown, K>(fields),
    field<RORec<GID, Grp>, D>(map1(gid, root<D>().of('_id').expr())),
  )

/** One $group over a stats doc, then each field's map to the stored value. */
const statsGroup = <
  In extends O,
  Grp extends notArr,
  V extends Rec<K>,
  G extends Rec<K>,
  Val extends Record<K, unknown>,
  OldGrp extends notArr,
  K extends string,
>(
  id: Expr<Grp, In>,
  args: BoundOps<In, K, V, G, Val, Grp, OldGrp>,
): RawStages<unknown, In, Rec<'_id', Grp> & V> => {
  type Grouped = G
  type Row = Rec<'_id', Grp> & Grouped
  type Mapped = Rec<'_id', Grp> & V
  const row = root<Row>()
  const groupedFields = root<Grouped>()
  const grouped = $group_<Grouped, K>()(
    id,
    mapExact1<K, BoundOpHKT<In, K, V, G, Val, Grp, OldGrp>, GroupAccHKT<In, K, G>>(args, d =>
      d.group(d.value),
    ),
  )
  const maps = mapExactToObject1<K, BoundOpHKT<In, K, V, G, Val, Grp, OldGrp>, MapFnHKT<K, V, G>>(
    args,
    d => d.map,
  )
  const stored = mapExact1<K, BoundOpHKT<In, K, V, G, Val, Grp, OldGrp>, StoredExprHKT<Row, K, V>>(
    args,
    (_d, k) => maps[k](groupedFields.of(k).expr()),
  )
  return link<In, unknown>()
    .with<unknown, Row>(grouped)
    .with<unknown, Mapped>(
      $replaceWith_<Row, Mapped>(
        groupDoc<Row, Grp, V, K>(row.of<RORec<'_id', Grp>, '_id'>('_id').expr(), stored),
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
  V extends O & Record<K, unknown>,
  G extends Record<K, unknown> = V,
  Val extends Record<K, unknown> = V,
  K extends string = StrKey<V>,
> = {
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V>
  merges: Merges<V, K>
  /** Previous step's value-level ops (reuse via `$same` / `$dict`). */
  ops: GroupOps<K, V, G, Val>
  /**
   * Regroup. Exact `BoundOps` via `map1` — same shape as `$groupChain` (pin `NV`/`NG`/`NVal`
   * like `$groupChain<…, Spend0>` when inference cannot).
   */
  group<
    NGrp extends notArr,
    NV extends Rec<NK>,
    NG extends Rec<NK> = NV,
    NVal extends Record<NK, unknown> = NV,
    NK extends string = StrKey<NV>,
  >(
    nextId: <In>(id: Field<In, Grp>) => Expr<NGrp, In>,
    fields: <In>(
      prev: BoundExprs<In, K, V, G, Val>,
      id: Field<In, Grp>,
    ) => BoundOps<In, NK, NV, NG, NVal, NGrp, Grp>,
  ): GroupChain<T, NGrp, NV, NG, NVal, NK>
  /** Apply a terminal (e.g. `mergeId(out, extra)`). */
  then<R>(f: (chain: GroupChain<T, Grp, V, G, Val, K>) => R): R
}

export const finish = <
  T extends O,
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, VV, GG> = Loose<Grp, VV, GG>,
  K extends StrKey<Fields<VV, GG>> = StrKey<Fields<VV, GG>>,
>(
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & Fields<VV, GG>>,
  merges: Merges<Fields<VV, GG>, K>,
  out: SubMergeOut<Grp, VV, GG, EE, Out>,
  gid: AsLiteral<GI<GG>>,
  extra: ExprsExact<Extra<EE, VV, GG>, V_Grp<VV, GG, Grp>>,
  idPrefix = '',
): StreamRunnerParam<Delta<T>, 'out'> => {
  type MF = Fields<VV, GG>
  type Doc = Rec<'_id', Grp> & MF
  const projection = $replaceWith_<Doc, Rec<GI<GG>, Grp> & MF>(
    copyWithGroupId<MF, Grp, GI<GG>, O<MF>, Doc, K>(
      gid,
      mapExact<MF, FieldMergeHKT, ExprHKT<O<MF>>, K>(
        merges,
        <P extends K>(_merge: FieldMerge<MF[P]>, k: P) => root<O<MF>>().of(k).expr(),
      ),
    ),
  )
  return {
    raw: (first: boolean) =>
      link<Delta<T>>()
        .with<unknown, Doc>(stages)
        .with<unknown, Rec<GI<GG>, Grp> & MF>(projection)
        .with<unknown, 'out'>(
          subMerge<Grp, VV, GG, EE, Out, K>(merges, out, gid, extra, idPrefix, first),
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
                ...mapExactToObject<MF, FieldMergeHKT, ConstHKT<1>, K>(merges, () => 1),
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
  V extends O & Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
  K extends string,
>(
  ops: GroupOps<K, V, G, Val>,
): BoundExprs<In, K, V, G, Val> =>
  mapExact1<K, GroupOpHKT<K, V, G, Val>, BoundExprHKT<In, K, V, G, Val>>(ops, (op, k) => ({
    ...op,
    expr: root<In & Rec<typeof k, V[typeof k]>>().of(k).expr(),
  }))

const groupChain = <
  T extends O,
  Grp extends notArr,
  V extends O & Record<K, unknown>,
  G extends Record<K, unknown>,
  Val extends Record<K, unknown>,
  K extends string,
>(
  stages: RawStages<unknown, Delta<T>, Rec<'_id', Grp> & V>,
  ops: GroupOps<K, V, G, Val>,
): GroupChain<T, Grp, V, G, Val, K> => {
  const self: GroupChain<T, Grp, V, G, Val, K> = {
    stages,
    merges: mergesOf<K, V, G, Val>(ops),
    ops,
    group<
      NGrp extends notArr,
      NV extends Rec<NK>,
      NG extends Rec<NK> = NV,
      NVal extends Record<NK, unknown> = NV,
      NK extends string = StrKey<NV>,
    >(
      nextId: <In>(id: Field<In, Grp>) => Expr<NGrp, In>,
      fields: <In>(
        prev: BoundExprs<In, K, V, G, Val>,
        id: Field<In, Grp>,
      ) => BoundOps<In, NK, NV, NG, NVal, NGrp, Grp>,
    ) {
      type In = Rec<'_id', Grp> & V
      const idField = root<In>().of('_id')
      const bound = fields(prevExprs<In, V, G, Val, K>(ops), idField)
      return groupChain<T, NGrp, NV, NG, NVal, NK>(
        concatStages(stages, statsGroup<In, NGrp, NV, NG, NVal, Grp, NK>(nextId(idField), bound)),
        bound,
      )
    },
    then<R>(f: (chain: GroupChain<T, Grp, V, G, Val, K>) => R) {
      return f(self)
    },
  }
  return self
}

/** One group over source parts. `$sum` and `$pushDict` are this shape. */
export const $groupChain = <
  T extends O,
  Grp extends notArr,
  V extends O & Record<K, unknown>,
  G extends Record<K, unknown> = V,
  Val extends Record<K, unknown> = V,
  K extends string = StrKey<V>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulatorsX<T, K, V, G, Val>,
): GroupChain<T, Grp, V, G, Val, K> =>
  groupChain<T, Grp, V, G, Val, K>(subGroup<T, Grp, V, G, Val, K>(id, args), args)

/** Curried terminal for `.then(mergeId(out, extra))`. */
export const mergeId =
  <
    Grp extends notArr,
    V extends O & Record<K, unknown>,
    EE = {},
    Out extends Loose<Grp, V, '_id'> = Loose<Grp, V, '_id'>,
    K extends string = StrKey<V>,
  >(
    out: Extract<SubMergeOut<Grp, V, '_id', EE, Out>, { whenNotMatched: 'fail' }>['into'],
    extra: ExprsExact<Extra<EE, V, '_id'>, V_Grp<V, '_id', Grp>>,
  ) =>
  <T extends O, G extends Record<K, unknown>, Val extends Record<K, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val, K>,
  ) =>
    finish<T, Grp, V, '_id', EE, Out, K & StrKey<Fields<V, '_id'>>>(
      chain.stages,
      fieldMerges<V, '_id', K>(chain.merges, '_id'),
      { into: out, whenNotMatched: 'fail' },
      '_id',
      extra,
    )

/** Curried terminal for `.then(mergeGroup(out, extra))`. */
export const mergeGroup =
  <
    Grp extends notArr,
    V extends O & Record<K, unknown>,
    EE = {},
    Out extends Loose<Grp, V, '_grp'> = Loose<Grp, V, '_grp'>,
    K extends string = StrKey<V>,
  >(
    out: Extract<SubMergeOut<Grp, V, '_grp', EE, Out>, { whenNotMatched: 'insert' }>['into'],
    extra: ExprsExact<Extra<EE, V, '_grp'>, V_Grp<V, '_grp', Grp>>,
    idPrefix = '',
  ) =>
  <T extends O, G extends Record<K, unknown>, Val extends Record<K, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val, K>,
  ) =>
    finish<T, Grp, V, '_grp', EE, Out, K & StrKey<Fields<V, '_grp'>>>(
      chain.stages,
      fieldMerges<V, '_grp', K>(chain.merges, '_grp'),
      { into: out, whenNotMatched: 'insert' },
      '_grp',
      extra,
      idPrefix,
    )

/** Curried terminal for `.then(mergeInto(out, gid, extra))`. */
export const mergeInto =
  <
    Grp extends notArr,
    V extends O & Record<K, unknown>,
    GG extends string,
    EE = {},
    Out extends Loose<Grp, V, GG> = Loose<Grp, V, GG>,
    K extends string = StrKey<V>,
  >(
    out: SubMergeOut<Grp, V, GG, EE, Out>,
    gid: AsLiteral<GI<GG>>,
    extra: ExprsExact<Extra<EE, V, GG>, V_Grp<V, GG, Grp>>,
    idPrefix = '',
  ) =>
  <T extends O, G extends Record<K, unknown>, Val extends Record<K, unknown>>(
    chain: GroupChain<T, Grp, V, G, Val, K>,
  ) =>
    finish<T, Grp, V, GG, EE, Out, K & StrKey<Fields<V, GG>>>(
      chain.stages,
      fieldMerges<V, GG, K>(chain.merges, gid),
      out,
      gid,
      extra,
      idPrefix,
    )

export const asGroupChain = groupChain
