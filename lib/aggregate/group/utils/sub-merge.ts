import { getWhenMatched } from '../../$merge'
import type {
  AsLiteral,
  ID,
  O,
  RWCollection,
  RORec,
  Rec,
  Replace,
  StrKey,
  notArr,
  Omit,
  Exclude,
} from '../../../../types'
import { mergeObjects, now, rand } from '../../../expression'
import { concat, field, type ExprHKT, type ExprsExact } from '../../../expression/concat'
import { current, nil, val } from '../../../expression/val'
import { ctx, root } from '../../../field'
import type { DeletedAt, IsDeleted, Model, RawStages, TS } from '../../../types'
import type { FieldMergeHKT, Merges } from '../../../types/accumulator'
import { set, subUpdater, to, type UpdaterHKT, type UpdaterQHKT } from '../../../update/updater'
import { mapExact0, omitExact, spread, type MapO, type MappedHKT } from '../../../utils/map-object'
import { $replaceWith_, unsafe$set_ } from '../../mongo-stages'
import { $merge_ } from '../../out'
import { link } from '../../prefix'

type GI<GG> = Exclude<GG, keyof TS>
export type IdAndTsKeys = keyof (TS & ID)
/** Fields written by `subMerge` itself; grouped and extra fields can't use these names. */
export type Reserved = IdAndTsKeys | keyof DeletedAt

type V<VV, GG extends string> = Omit<VV, Reserved | GI<GG>>
export type Prepare<Grp, GG extends string> = TS & ID & Rec<GI<GG>, Grp>
type Par<T> = { [P in keyof T]?: T[P] | null }

export type Loose<Grp, VV, GG extends string> = Prepare<Grp, GG> & Par<V<VV, GG>> & DeletedAt
export type Strict<Grp, VV, GG extends string, EE> = Prepare<Grp, GG> &
  V<VV, GG> &
  Extra<EE, VV, GG>
export type V_Grp<VV, GG extends string, Grp> = Rec<GI<GG>, Grp> & V<VV, GG>
export type Extra<EE, VV, GG extends string> = Omit<EE, Reserved | GI<GG> | keyof V<VV, GG>>

type OrReplace<T, V> = T | Replace<T, V>
type ND = { readonly deletedAt?: null }

/** `_id` is only generated when the group key is stored elsewhere. */
type Stamp<GG extends string> = Omit<TS & ID, GI<GG>>
type StrictReady<Grp extends notArr, VV extends O, GG extends string, EE> = V_Grp<VV, GG, Grp> &
  O<Stamp<GG>> &
  O<Extra<EE, VV, GG>>
type InsertReady<Grp extends notArr, VV extends O, GG extends string, EE> = StrictReady<
  Grp,
  VV,
  GG,
  EE
> &
  O<ND>
type DiscardReady<Grp extends notArr, VV extends O, GG extends string, EE> = StrictReady<
  Grp,
  VV,
  GG,
  EE
> &
  O<IsDeleted>

type Touched<EE, VV, GG extends string> = TS &
  Omit<Extra<EE, VV, GG>, keyof TS>

type TouchedInsert<EE, VV, GG extends string> = TS &
  ND &
  Omit<Extra<EE, VV, GG>, keyof (TS & ND)>

type Matched<Out, VV extends O, GG extends string, X> = Replace<Replace<Out, V<VV, GG>>, X>
type MatchedKeep<Out, VV extends O, GG extends string, EE> = Matched<Out, VV, GG, Touched<EE, VV, GG>>
type MatchedInsert<Out, VV extends O, GG extends string, EE> = Matched<
  Out,
  VV,
  GG,
  TouchedInsert<EE, VV, GG>
>

export type MergedInput<Out, VV, Grp, GG extends string, EE> = OrReplace<
  Replace<Replace<Out, V<VV, GG>>, Extra<EE, VV, GG>> & Model,
  TS & ID & V_Grp<VV, GG, Grp> & Extra<EE, VV, GG>
>

type SubMergeInInsert<Out, VV extends O, Grp extends notArr, GG extends string, EE> =
  | Out
  | MatchedInsert<Out, VV, GG, EE>
  | InsertReady<Grp, VV, GG, EE>
type SubMergeInDiscard<Out, VV extends O, Grp extends notArr, GG extends string, EE> =
  | Out
  | MatchedKeep<Out, VV, GG, EE>
  | DiscardReady<Grp, VV, GG, EE>
export type SubMergeInFail<Out, VV extends O, GG extends string, EE> =
  | Out
  | MatchedKeep<Out, VV, GG, EE>

type SubMergeIntoFail<
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE,
  Out extends Loose<Grp, VV, GG>,
> = RWCollection<SubMergeInFail<Out, VV, GG, EE>, Out>

type SubMergeIntoInsert<
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE,
  Out extends Loose<Grp, VV, GG>,
> = RWCollection<SubMergeInInsert<Out, VV, Grp, GG, EE>, Out>

type SubMergeIntoDiscard<
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE,
  Out extends Loose<Grp, VV, GG>,
> = RWCollection<SubMergeInDiscard<Out, VV, Grp, GG, EE>, Out>

type SubMergeTeardown<Out> = { teardownMatch?: Partial<Out> }

export type SubMergeOut<
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, VV, GG> = Loose<Grp, VV, GG>,
> =
  | ({ whenNotMatched: 'insert'; into: SubMergeIntoInsert<Grp, VV, GG, EE, Out> } & SubMergeTeardown<Out>)
  | ({ whenNotMatched: 'discard'; into: SubMergeIntoDiscard<Grp, VV, GG, EE, Out> } & SubMergeTeardown<Out>)
  | ({ whenNotMatched: 'fail'; into: SubMergeIntoFail<Grp, VV, GG, EE, Out> } & SubMergeTeardown<Out>)

export const subMerge = <
  Grp extends notArr,
  VV extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, VV, GG> = Loose<Grp, VV, GG>,
  K extends StrKey<V<VV, GG>> = StrKey<V<VV, GG>>,
>(
  merges: Merges<V<VV, GG>, K>,
  out: SubMergeOut<Grp, VV, GG, EE, Out>,
  gid: AsLiteral<GI<GG>>,
  // ExprsExact<Extra, V_Grp>
  extra: ExprsExact<Extra<EE, VV, GG>, V_Grp<VV, GG, Grp>>,
  idPrefix: string,
  first: boolean,
): RawStages<unknown, V_Grp<VV, GG, Grp>, 'out'> => {
  type GID = GI<GG>
  type V_Grp = Rec<GID, Grp> & V
  type ReadyForMerge = StrictReady<Grp, VV, GG, EE>
  type InsertReady = ReadyForMerge & O<ND>
  type DiscardReady = ReadyForMerge & O<IsDeleted>
  type V = Omit<VV, Reserved | GID>
  type PV = Par<V>
  type New = RORec<'new', ReadyForMerge>
  type Extra = Omit<EE, Reserved | GID | keyof V>
  type ReadyForExtra = Replace<Out, V>

  const e: ExprsExact<Extra, ReadyForExtra> = extra
  type OldAndNew<T = Out> = Rec<'old', Out> & Rec<'merged', T>
  const mergeOldWithNew: MapO<V, UpdaterQHKT<OldAndNew, Out, V, K, New, never>, K> = mapExact0<
    V,
    MappedHKT<V, FieldMergeHKT>,
    UpdaterQHKT<OldAndNew, Out, V, K, New, never>,
    K
  >(merges, (merge, k) =>
    to(
      first
        ? ctx<O<V>>()('new').of(k).expr()
        : merge<OldAndNew, New>(
            root<Rec<'old', O<PV>>>().of('old').of(k).expr(),
            ctx<O<V>>()('new').of(k).expr(),
          ),
    ),
  )

  const mergeAggregates: RawStages<O, OldAndNew, OldAndNew<ReadyForExtra>, New> = unsafe$set_<
    O,
    OldAndNew,
    OldAndNew<ReadyForExtra>,
    New
  >(
    set<Rec<'merged', ReadyForExtra>>()({
      merged: ['merged', set<V, K>()(mergeOldWithNew)],
    }),
  )

  type Update<R, X, C = unknown, Subset extends X = X> = UpdaterHKT<R, R, X, C, never, Subset>

  const whenMatchedStages = <X extends TS>(fields: ExprsExact<X, ReadyForExtra>) => {
    type Merged = Replace<ReadyForExtra, X>
    const updater = set<X>()<ReadyForExtra, ReadyForExtra, New>(
      mapExact0<X, MappedHKT<X, ExprHKT<ReadyForExtra>>, Update<ReadyForExtra, X>>(fields, to),
    )
    return link<Out, New>()
      .with<O, OldAndNew>(
        $replaceWith_(
          field({
            old: ['old', root<Out>().expr()],
            merged: ['merged', root<Out>().expr()],
          }),
        ),
      )
      .with<O, OldAndNew<ReadyForExtra>>(mergeAggregates)
      .with<O, OldAndNew<Merged>>(
        unsafe$set_<O, OldAndNew<ReadyForExtra>, OldAndNew<Merged>, New>(
          set<Rec<'merged', Merged>>()({
            merged: [
              'merged',
              subUpdater<OldAndNew<ReadyForExtra>, ReadyForExtra, ReadyForExtra, Merged, New>(
                updater,
                root<OldAndNew<ReadyForExtra>>().of('merged'),
              ),
            ],
          }),
        ),
      )
      .with<O, Out | Merged>(getWhenMatched<Out, Merged>(out.whenNotMatched, null)).stages
  }

  const touched: ExprsExact<TS, ReadyForExtra> = { touchedAt: ['touchedAt', current] }
  const keepStages = () =>
    whenMatchedStages<Touched<EE, VV, GG>>(spread<Extra, TS, ExprHKT<ReadyForExtra>>(e, touched))

  const stamp: ExprsExact<TS & ID, V_Grp> = {
    _id: ['_id', idPrefix ? concat(val(idPrefix), rand) : rand],
    touchedAt: ['touchedAt', current],
  }
  const ownStamp = omitExact<TS & ID, ExprHKT<V_Grp>, GID>(
    stamp,
    (k): k is StrKey<Stamp<GG>> => k !== gid,
  )
  const ready = $replaceWith_<V_Grp, ReadyForMerge>(
    mergeObjects<V_Grp & O<Stamp<GG>>, O<Extra>, V_Grp>(
      mergeObjects<V_Grp, O<Stamp<GG>>, V_Grp>(
        root<V_Grp>().expr(),
        field<Stamp<GG>, V_Grp>(ownStamp),
      ),
      field<Extra, V_Grp>(extra),
    ),
  )
  const stages = link<V_Grp>().with<unknown, ReadyForMerge>(ready)

  if (out.whenNotMatched === 'insert') {
    const insertMarker = $replaceWith_<ReadyForMerge, InsertReady>(
      mergeObjects<ReadyForMerge, O<ND>, ReadyForMerge>(
        root<ReadyForMerge>().expr(),
        field<ND, ReadyForMerge>({ deletedAt: ['deletedAt', nil] }),
      ),
    )
    const revived: ExprsExact<TS & ND, ReadyForExtra> = {
      touchedAt: ['touchedAt', current],
      deletedAt: ['deletedAt', nil],
    }
    return stages
      .with<unknown, InsertReady>(insertMarker)
      .with<unknown, 'out'>(
        $merge_<InsertReady, Out, New, Out | MatchedInsert<Out, VV, GG, EE>>({
          into: out.into,
          whenNotMatched: 'insert',
          on: root<Out | InsertReady>().of(gid),
          vars: { new: ['new', root<InsertReady>().expr()] },
          stages: 'ctx',
          whenMatched: whenMatchedStages<TouchedInsert<EE, VV, GG>>(
            spread<Extra, TS & ND, ExprHKT<ReadyForExtra>>(e, revived),
          ),
        }),
      ).stages
  }

  if (out.whenNotMatched === 'discard') {
    const discardMarker = $replaceWith_<ReadyForMerge, DiscardReady>(
      mergeObjects<ReadyForMerge, O<IsDeleted>, ReadyForMerge>(
        root<ReadyForMerge>().expr(),
        field<IsDeleted, ReadyForMerge>({ deletedAt: ['deletedAt', now()] }),
      ),
    )
    return stages
      .with<unknown, DiscardReady>(discardMarker)
      .with<unknown, 'out'>(
        $merge_<DiscardReady, Out, New, Out | MatchedKeep<Out, VV, GG, EE>>({
          into: out.into,
          whenNotMatched: 'insert',
          on: root<Out | DiscardReady>().of(gid),
          vars: { new: ['new', root<DiscardReady>().expr()] },
          stages: 'ctx',
          whenMatched: keepStages(),
        }),
      ).stages
  }

  return stages.with<unknown, 'out'>(
    $merge_<ReadyForMerge, Out, New, Out | MatchedKeep<Out, VV, GG, EE>>({
      into: out.into,
      whenNotMatched: 'fail',
      on: root<Out | ReadyForMerge>().of(gid),
      vars: { new: ['new', root<ReadyForMerge>().expr()] },
      stages: 'ctx',
      whenMatched: keepStages(),
    }),
  ).stages
}
