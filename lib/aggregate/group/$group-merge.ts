import type { Exclude, Omit } from '../../../types'
import type { AsLiteral, O, Rec, StrKey, doc, notArr } from '../../../types/json'
import type { ExprsExact } from '../../expression/concat'
import type { Delta, DeltaAccumulators, DeltaAccumulatorsX, Expr, StreamRunnerParam, TS } from '../../types'
import { finish } from './chain'
import { mergesOf, openDelta, subGroup } from './utils/sub-group'
import { type Extra, type Loose, type Reserved, type SubMergeOut, type V_Grp } from './utils/sub-merge'

type Denied<GID = never> = Reserved | GID
type GI<GG> = Exclude<GG, keyof TS>

export type GroupMergeOut<
  Grp extends notArr,
  V extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, V, GG> = Loose<Grp, V, GG>,
> = SubMergeOut<Grp, V, GG, EE, Out>

export type GroupMergeCollection<
  WhenNotMatched extends GroupMergeOut<never, never, never>['whenNotMatched'],
  Grp extends notArr,
  V extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, V, GG> = Loose<Grp, V, GG>,
> = (GroupMergeOut<Grp, V, GG, EE, Out> & { whenNotMatched: WhenNotMatched })['into']

export const $groupMerge = <
  T extends O,
  Grp extends notArr,
  V extends O,
  GG extends string,
  EE = {},
  Out extends Loose<Grp, V, GG> = Loose<Grp, V, GG>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulators<T, O & Omit<V, Denied<GI<GG>>>>,
  out: GroupMergeOut<Grp, V, GG, EE, Out>,
  gid: AsLiteral<GI<GG>>,
  extra: ExprsExact<Extra<EE, V, GG>, V_Grp<V, GG, Grp>>,
  idPrefix = '',
): StreamRunnerParam<Delta<T>, 'out'> =>
  openDelta<T, O & Omit<V, Denied<GI<GG>>>>(args)(
    <
      G extends Record<StrKey<O & Omit<V, Denied<GI<GG>>>>, unknown>,
      Val extends Record<StrKey<O & Omit<V, Denied<GI<GG>>>>, unknown>,
    >(
      opened: DeltaAccumulatorsX<
        T,
        StrKey<O & Omit<V, Denied<GI<GG>>>>,
        O & Omit<V, Denied<GI<GG>>>,
        G,
        Val
      >,
    ) =>
      finish(
        subGroup<T, Grp, O & Omit<V, Denied<GI<GG>>>, G, Val>(id, opened),
        mergesOf<StrKey<O & Omit<V, Denied<GI<GG>>>>, O & Omit<V, Denied<GI<GG>>>, G, Val>(opened),
        out,
        gid,
        extra,
        idPrefix,
      ),
  )

export type GroupIdCollection<
  V extends O,
  EE = {},
  Out extends Loose<string, V, '_id'> = Loose<string, V, '_id'>,
> = GroupMergeCollection<'fail', string, V, '_id', EE, Out>
export const $groupId = <
  T extends O,
  V extends O,
  EE = {},
  Out extends Loose<string, V, '_id'> = Loose<string, V, '_id'>,
>(
  id: Expr<string, T>,
  args: DeltaAccumulators<T, O & Omit<V, Denied>>,
  out: GroupIdCollection<V, EE, Out>,
  extra: ExprsExact<Omit<EE, Reserved | keyof Omit<V, Reserved>>, doc & Omit<V, Reserved>>,
): StreamRunnerParam<Delta<T>, 'out'> =>
  $groupMerge<T, string, V, '_id', EE, Out>(
    id,
    args,
    { into: out, whenNotMatched: 'fail' },
    '_id',
    extra,
  )

export type GroupCollection<
  Grp extends notArr,
  V extends O,
  EE = {},
  Out extends Loose<Grp, V, '_grp'> = Loose<Grp, V, '_grp'>,
> = GroupMergeCollection<'insert', Grp, V, '_grp', EE, Out>
export const $group = <
  T extends O,
  Grp extends notArr,
  V extends O,
  EE = {},
  Out extends Loose<Grp, V, '_grp'> = Loose<Grp, V, '_grp'>,
>(
  id: Expr<Grp, T>,
  args: DeltaAccumulators<T, O & Omit<V, Denied<'_grp'>>>,
  out: GroupCollection<Grp, V, EE, Out>,
  extra: ExprsExact<
    Omit<EE, Reserved | '_grp' | Exclude<keyof V, Reserved | '_grp'>>,
    Rec<'_grp', Grp> & Omit<V, Reserved | '_grp'>
  >,
  idPrefix = '',
): StreamRunnerParam<Delta<T>, 'out'> =>
  $groupMerge<T, Grp, V, '_grp', EE, Out>(
    id,
    args,
    { into: out, whenNotMatched: 'insert' },
    '_grp',
    extra,
    idPrefix,
  )
