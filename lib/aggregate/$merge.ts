import type {
  ConstHKT,
  Filter,
  HKT,
  I,
  IdHKT,
  Omit,
  Exclude,
  OPick,
  RWCollection,
  WriteonlyCollection,
} from '../../types'
import type { doc, ID, N, O, PRRec, rawItem, Rec, Replace, RORec, StrKey } from '../../types/json'
import { mergeObjects, ne, notNull, now, or } from '../expression'
import { field, type ExprHKT, type ExprsExact } from '../expression/concat'
import { $ifNull, and, eq, eqTyped, ite, sub } from '../expression/logic'
import { current, nil, val } from '../expression/val'
import { ctx, Field, root } from '../field'
import type {
  Before,
  DeletedAt,
  Delta,
  Expr,
  IsDeleted,
  Model,
  RawStages,
  StreamRunnerParam,
  TeardownRecord,
  TS,
} from '../types'
import { set, to } from '../update'
import { id } from '../utils/json'
import { mapExact, mapExactToObject, spread, type Exact, type MappedHKT } from '../utils/map-object'
import { $replaceWith_, unsafe$set_ } from './mongo-stages'
import { $merge_ } from './out'
import { link } from './prefix'

type OutInputE<T, E, A = T | null> = ID & Rec<'after', A> & E
type Allowed<K extends string> = Exclude<K, keyof (TS & ID)>

export type Patch<V, KK extends StrKey<V> = StrKey<V>> = (
  | (OPick<V, Allowed<KK>> & ID)
  | (Rec<Allowed<KK>, N> & ID)
) &
  TS
type TakeDoc<V, E = ID, KK extends StrKey<V> = StrKey<V>> = OPick<V, Allowed<KK>> & E
type ND = { readonly deletedAt?: null }

type SafeE<E> = Omit<E, `$${string}` | keyof ID>
/** Target docs may carry the subset markers; docs outside the subset can hold anything there. */
type ExtKeys<EEE> = PRRec<StrKey<Omit<SafeE<EEE>, keyof (ND & TS)>>>

type Args<P, Out> = [added: Expr<P, unknown, { new: P }>, old: Expr<Out, Out>]
type Result<P> = Expr<P, unknown, { new: P }>
type Update<P, Out> = (...args: Args<P, Out>) => Result<P>
type UpdateF<P, Out> = <K extends keyof IsDeleted>(
  ...args: Args<Replace<P, RORec<K, Date>>, Out>
) => Result<Replace<P, RORec<K, Date>>>

export const getSubsetMatchForExt = <
  Out extends Model & PRRec<StrKey<E>>,
  E extends Record<keyof E, rawItem>,
>(
  ext: Exact<E, IdHKT>,
): null | Expr<boolean, Rec<'old', Out>> => {
  type OldAndMerged = Rec<'old', Out>
  const extObj: Record<StrKey<E>, Expr<boolean, OldAndMerged>> = mapExactToObject<
    E,
    IdHKT,
    ConstHKT<Expr<boolean, OldAndMerged>>
  >(ext, (v, k) => {
    return eq<unknown, OldAndMerged>(root<OldAndMerged>().of('old').of(k).expr())(val(v))
  })
  const checks = Object.values<Expr<boolean, OldAndMerged>>(extObj)
  return checks.length ? (checks.length === 1 ? checks[0]! : and(...checks)) : null
}

export const getWhenMatchedForMerge = <
  Out extends Model,
  P extends O & ID & TS,
  K extends keyof IsDeleted,
>(
  whenNotMatched: 'discard' | 'fail' | 'insert',
  update: Update<Replace<P, RORec<K, Date>>, Out>,
  canWrite: Expr<boolean, Rec<'old', Out>> | null,
  previousDeletedAt: Expr<Date | N, Out, RORec<'new', Replace<P, RORec<K, Date>>>>,
): RawStages<O, Out, Out | Replace<Out, P>, RORec<'new', Replace<P, RORec<K, Date>>>> => {
  const orNull = <T, C>(e: Expr<Date | N, T, C>) =>
    whenNotMatched === 'discard' ? $ifNull(e, nil) : e
  type PP = Replace<P, RORec<K, Date>>

  type Merged = Replace<Out, P>
  type OldAndMerged = Rec<'old', Out> & Rec<'merged', Merged>

  const deletedAt = orNull(previousDeletedAt)
  const merged = mergeObjects<Out, PP | O<DeletedAt>, Out, { new: PP }>(
    root<Out>().expr(),
    update(ctx<PP>()('new').expr(), root<Out>().expr()),
    field<O<DeletedAt>, Out, { new: PP }>({
      deletedAt: ['deletedAt', deletedAt],
    }),
  ) as Expr<Replace<Out, P>, Out, { new: PP }>
  return link<Out, { new: PP }>()
    .with(
      $replaceWith_<Out, OldAndMerged, { new: PP }>(
        field<OldAndMerged, Out, { new: PP }>({
          old: ['old', root<Out>().expr()],
          merged: ['merged', merged],
        }),
      ),
    )
    .with(getWhenMatched<Out, Merged>(whenNotMatched, canWrite)).stages
}
export const getWhenMatched = <Out extends Model, Merged extends O & TS>(
  whenNotMatched: 'discard' | 'fail' | 'insert',
  canWrite: Expr<boolean, Rec<'old', Out> & Rec<'merged', Merged>> | null,
): RawStages<O, Rec<'old', Out> & Rec<'merged', Merged>, Out | Merged> => {
  const orNull = <T, C>(e: Expr<Date | N, T, C>) =>
    whenNotMatched === 'discard' ? $ifNull(e, nil) : e

  type OldAndMerged = Rec<'old', Out> & Rec<'merged', Merged>
  const preMergeOld: Expr<Out, OldAndMerged> = mergeObjects<
    Out,
    O<DeletedAt>,
    OldAndMerged
  >(
    root<OldAndMerged>().of('old').expr(),
    field<O<DeletedAt> & TS, OldAndMerged>({
      deletedAt: ['deletedAt', orNull(root<OldAndMerged>().of('old').of('deletedAt').expr())],
      touchedAt: ['touchedAt', root<OldAndMerged>().of('merged').of('touchedAt').expr()],
    }),
  )

  const diff = ne<Out | Merged, OldAndMerged>(preMergeOld)(root<OldAndMerged>().of('merged').expr())
  const useNew = canWrite
    ? and(diff, or(notNull(root<OldAndMerged>().of('old').of('deletedAt').expr()), canWrite))
    : diff

  return link<OldAndMerged>().with(
    $replaceWith_<OldAndMerged, Out | Merged>(
      ite<Out | Merged, OldAndMerged>(
        useNew,
        root<OldAndMerged>().of('merged').expr(),
        root<OldAndMerged>().of('old').expr(),
      ),
    ),
  ).stages
}

type MergeCollection<V extends O, Out extends Model> =
  | {
      coll: RWCollection<Out | Replace<Out, Patch<V>> | Replace<Patch<V>, IsDeleted>, Out>
      whenNotMatched: 'discard'
    }
  | {
      coll: RWCollection<Out | Replace<Out, Patch<V>>, Out>
      whenNotMatched: 'fail'
    }
type MergeUpdate<V, Out> = UpdateF<
  ((OPick<V, Allowed<StrKey<V>>> & ID) | (Rec<Allowed<StrKey<V>>, N> & ID)) & TS,
  Out
>

const $mergeX = <
  V extends O,
  Out extends Model & ExtKeys<EEE>,
  Source extends O,
  SourcePart extends doc,
  EEE extends { [K in keyof EEE]: rawItem },
  Intermediate extends O = Source,
>(
  out: MergeCollection<V, Out>,
  keys: ExprsExact<TakeDoc<V, unknown>, SourcePart>,
  f: Field<Intermediate, SourcePart>,
  map: (x: Expr<Patch<V>, Intermediate>) => Expr<Patch<V>, Source>,
  ext: Exact<Omit<SafeE<EEE>, keyof (ND & TS)>, IdHKT>,
  update: MergeUpdate<V, Out>,
): StreamRunnerParam<Source, 'out'> => {
  type EE = SafeE<EEE>
  type E = Omit<EE, keyof (ND & TS)>
  type K = Allowed<StrKey<V>>
  type T = OPick<V, K> & ID
  type P = (T | (Rec<K, N> & ID)) & TS
  type In1 = Out | Replace<Out, P> | Replace<P, IsDeleted>
  type In2 = Out | Replace<Out, P>
  const patch: ExprsExact<OPick<V, K>, Intermediate> = mapExact<
    OPick<V, K>,
    ExprHKT<SourcePart>,
    ExprHKT<Intermediate>
  >(keys, <P extends StrKey<OPick<V, K>>>(v: Expr<OPick<V, K>[P], SourcePart>) => {
    return $ifNull<OPick<V, K>[P], Intermediate, unknown>(sub(v, f), nil)
  })
  interface EqHKT<Dom = unknown> extends HKT<Dom> {
    readonly out: Record<'$eq', I<Dom, this>>
  }
  const filter: {
    readonly [K in StrKey<E>]: Record<'$eq', E[K]>
  } = mapExactToObject<E, IdHKT, MappedHKT<E, EqHKT>>(ext, v => ({ $eq: v }))
  const sameSubset = getSubsetMatchForExt<Out, E>(ext)

  const setDeleted = out.whenNotMatched === 'discard'

  const replacer: Expr<Patch<V>, Source> = map(
    field<T & TS, Intermediate>(
      spread<OPick<V, K>, ID & TS, ExprHKT<Intermediate>, keyof O, O[keyof O]>(patch, {
        _id: ['_id', f.of('_id').expr()],
        touchedAt: ['touchedAt', current],
      }),
    ),
  )

  const sss: RawStages<unknown, P, 'out'> = setDeleted
    ? link<P>()
        .with<O, Replace<P, IsDeleted>>(
          unsafe$set_<O, P, Replace<P, IsDeleted>>(
            set<IsDeleted>()({
              deletedAt: ['deletedAt', to<P, Date>(now())],
            }),
          ),
        )
        .with(
          $merge_<Replace<P, IsDeleted>, Out, unknown, In1>({
            into: out.coll,
            on: root<doc>().of('_id'),
            whenNotMatched: 'insert',
            stages: true,
            whenMatched: getWhenMatchedForMerge<Out, P, keyof IsDeleted>(
              out.whenNotMatched,
              update,
              sameSubset,
              root<Out>().of<DeletedAt, 'deletedAt'>('deletedAt').expr(),
            ),
          }),
        ).stages
    : link<P>().with(
        $merge_<P, Out, unknown, In2>({
          into: out.coll,
          on: root<doc>().of('_id'),
          whenNotMatched: 'fail',
          stages: true,
          whenMatched: getWhenMatchedForMerge<Out, P, never>(
            out.whenNotMatched,
            update,
            sameSubset,
            root<Out>().of<DeletedAt, 'deletedAt'>('deletedAt').expr(),
          ),
        }),
      ).stages

  const teardown = <W>(coll: WriteonlyCollection<W>): TeardownRecord<W, 'updateMany'> => ({
    collection: coll,
    method: 'updateMany',
    params: [
      filter as Filter<W>,
      [
        {
          $unset: Object.keys(
            mapExactToObject<TakeDoc<V, unknown>, ExprHKT<SourcePart>, ConstHKT<1>>(keys, () => 1),
          ),
        },
      ],
    ],
  })
  return {
    raw: (first: boolean): RawStages<unknown, Source, 'out'> =>
      link<Source>().with<unknown, P>($replaceWith_<Source, P>(replacer)).with<unknown, 'out'>(sss)
        .stages,
    teardown: c => c(teardown(out.coll)),
  }
}

export const $mergeId =
  <V extends O>() =>
  <
    SourcePart extends doc,
    Out extends Model & ExtKeys<EEE>,
    E = unknown,
    EEE extends { [K in keyof EEE]: rawItem } = {},
  >(
    out: MergeCollection<V, Out>,
    keys: ExprsExact<TakeDoc<V, unknown>, SourcePart>,
    id: Expr<string, OutInputE<TakeDoc<V>, E, null>>,
    ext: Exact<Omit<SafeE<EEE>, keyof (ND & TS)>, IdHKT>,
    update: MergeUpdate<V, Out> = x => x,
  ): StreamRunnerParam<OutInputE<SourcePart, E>, 'out'> => {
    type OutInput<T, A = T | null> = OutInputE<T, E, A>
    interface AfterHKT<T> extends HKT {
      readonly out: OutInput<T> & RORec<'after', I<unknown, this>>
    }
    type KK = StrKey<V>
    type K = Allowed<KK>
    type T = TakeDoc<V>
    type Patch = (T | (Rec<K, N> & ID)) & TS

    type Source = OutInputE<SourcePart, E>
    type Intermediate = OutInputE<0, E, SourcePart>

    return $mergeX<V, Out, Source, SourcePart, EEE, Intermediate>(
      out,
      keys,
      root<Intermediate>().of('after'),
      or => {
        return ite<Patch, null, SourcePart, AfterHKT<SourcePart>>(
          eqTyped<null, SourcePart, AfterHKT<SourcePart>>(
            root<OutInput<SourcePart>>().of('after').expr(),
            nil,
          ),
          field<RORec<K, N> & ID & TS, OutInput<T, null>>(
            spread<RORec<K, N>, ID & TS, ExprHKT<OutInput<T, null>>>(
              mapExact<OPick<V, Allowed<KK>>, ExprHKT<SourcePart>, ConstHKT<Expr<null, unknown>>>(
                keys,
                () => nil,
              ),
              {
                _id: ['_id', id],
                touchedAt: ['touchedAt', current],
              },
            ),
          ),
          or,
        )
      },
      ext,
      update,
    )
  }

export const $simpleMergePart =
  <V extends O>() =>
  <Source extends doc, Out extends Model & ExtKeys<EEE>, EEE extends { [K in keyof EEE]: rawItem }>(
    out: MergeCollection<V, Out>,
    keys: ExprsExact<TakeDoc<V, unknown>, Source>,
    ext: Exact<Omit<SafeE<EEE>, keyof (ND & TS)>, IdHKT>,
    update: MergeUpdate<V, Out> = x => x,
  ): StreamRunnerParam<Source, 'out'> =>
    $mergeX<V, Out, Source, Source, EEE>(out, keys, root(), id, ext, update)

export const $simpleMerge =
  <V extends O>() =>
  <Source extends doc, Out extends Model>(
    out: RWCollection<Out | Replace<Out, Patch<V>> | Replace<Patch<V>, IsDeleted>, Out>,
    keys: ExprsExact<TakeDoc<V, unknown>, Source>,
    whenNotMatched: 'fail' | 'discard' = 'fail',
    update: MergeUpdate<V, Out> = x => x,
  ): StreamRunnerParam<Source, 'out'> =>
    $mergeX<V, Out, Source, Source, {}>({ coll: out, whenNotMatched }, keys, root(), id, {}, update)

export const $mergePart =
  <V extends O>() =>
  <Out extends Model & ExtKeys<EEE>, SourcePart extends doc, EEE extends { [K in keyof EEE]: rawItem }>(
    out: RWCollection<Out | Replace<Out, Patch<V>>, Out>,
    keys: ExprsExact<TakeDoc<V, unknown>, SourcePart>,
    ext: Exact<Omit<SafeE<EEE>, keyof (ND & TS)>, IdHKT>,
    update: MergeUpdate<V, Out> = x => x,
  ): StreamRunnerParam<Delta<SourcePart>, 'out'> => {
    type Doc = Rec<'before', (doc & SourcePart) | null>
    return $mergeId<V>()<SourcePart, Out, Before<SourcePart | null>, EEE>(
      { coll: out, whenNotMatched: 'fail' },
      keys,
      assertNotNull(
        root<Doc>().of<Doc, 'before', 1>('before').of<doc & SourcePart, '_id', null>('_id').expr(),
      ),
      ext,
      update,
    )
  }
export const $merge =
  <V extends O>() =>
  <Out extends Model, SourcePart extends doc>(
    out: RWCollection<Out | Replace<Out, Patch<V>>, Out>,
    keys: ExprsExact<TakeDoc<V, unknown>, SourcePart>,
    update: MergeUpdate<V, Out> = x => x,
  ): StreamRunnerParam<Delta<SourcePart>, 'out'> =>
    $mergePart<V>()<Out, SourcePart, {}>(out, keys, {}, update)

const assertNotNull = <T, D, C>(expr: Expr<T | N, D, C>) => expr as Expr<T, D, C>
