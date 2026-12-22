import type { Arr, AsLiteral, BeforeHKT, Exclude, ID, IdHKT, N, O, Omit, Rec, RORec, doc, rawItem } from '../../../types'
import { $ifNull, concat, field, mergeObjects, nil, val } from '../../expression'
import { root, type Field } from '../../field'
import type { Before, NTrue, RawStages, TStages, UBefore } from '../../types'
import { set, to } from '../../update'
import { map1 } from '../../utils/json'
import { $set1, $setEnvelopeId1, $simpleLookup1, $unwind1, unsafe$set1 } from '../mongo-stages'
import { link } from '../prefix'
import type { JoinId } from '../unwind'

type s = string
type Flag = Rec<'before', NTrue>
const at = <T extends O>() => root<Before<T>>().of('before')
const envelopeId = <T extends doc>() => root<Before<T>>().of('_id')

/** Join rows of a snapshot. The envelope `_id` and `deleted` are composed, the document only gains `as`. */
export const $lookupRaw = <
  LQ extends O,
  LE extends LQ & ID,
  RQ extends O,
  RE extends RQ & ID,
  BRB extends Before<RQ>,
  RS extends UBefore<RQ>,
  S extends rawItem,
  As extends s,
  Null extends null = never,
>(
  { field1, field2 }: { field1: Field<LQ, S | Arr<S>>; field2: Field<RQ, S | Arr<S>> },
  { coll, exec, input }: TStages<RS, Before<RQ>, BRB, Before<RE>>,
  as: AsLiteral<Exclude<As, '_id'>>,
  k: JoinId<'left', 'right'>,
  includeNull?: Null,
): RawStages<
  Before<O & Omit<LQ, Exclude<As, '_id'>>>,
  Before<LE>,
  Before<LE & Rec<Exclude<As, '_id'>, RE | Null>>
> => {
  type Key = Exclude<As, '_id'>
  type Clean = O & Omit<LQ, Key>
  type In = LE & Rec<Key, Before<RE> | Null>
  type Out = LE & Rec<Key, RE | Null>
  type Doc = Before<In>
  const row = root<Doc>()
  const slot = row.of('before').of<In, Key, Null, 3>(as)
  const leftId = row.of('_id').expr()
  const rightId = slot.of<Before<RE>, '_id', Null>('_id').expr()
  const flag = $ifNull(
    row.of<Doc, 'deleted', undefined, 3>('deleted').of<Flag, 'before', undefined, 3>('before').expr(),
    slot
      .of<Before<RE>, 'deleted', Null | undefined, 3>('deleted')
      .of<Flag, 'before', Null | undefined, 3>('before')
      .expr(),
  )
  const nextId =
    k === 'left'
      ? leftId
      : $ifNull(typeof k === 'string' ? rightId : concat(leftId, val<s>(k[1]), rightId), leftId)
  return link<Before<LE>>()
    .with<Before<Clean>, Before<LE & Rec<Key, Arr<Before<RE>>>>>(
      $simpleLookup1<LE, Before<RE>, RS, Key, unknown, unknown, S | N>({
        coll,
        k: as,
        fields: {
          local: field1,
          foreign: root<UBefore<RQ>>().of('before').with(field2),
        },
        vars: {},
        pipeline: link<RS>().with<unknown, BRB>(input).with<unknown, Before<RE>>(exec).stages,
      })<BeforeHKT<O>>(at),
    )
    .with<Before<Clean>, Doc>($unwind1<LE, Key, Before<RE>, Null>(as, includeNull)<BeforeHKT<O>>(at))
    .with<Before<Clean>, Doc>($setEnvelopeId1<BeforeHKT<O>, Clean, In>(envelopeId, nextId))
    .with<Before<Clean>, Doc>(
      $set1<Before<Clean>, Doc, Doc>(
        set<RORec<'deleted', Flag>>()<Doc, Doc>({
          deleted: ['deleted', to(field<RORec<'before', NTrue>, Doc>({ before: ['before', flag] }))],
        }),
      )<IdHKT<O>>(root),
    )
    .with<Before<Clean>, Before<Out>>(
      unsafe$set1<Clean, In, Out>(
        to(
          mergeObjects<LE, Rec<Key, RE | Null>, In>(
            root<In>().expr(),
            field<RORec<Key, RE | Null>, In>(
              map1(
                as,
                $ifNull<RE | Null, In>(
                  root<In>().of<In, Key, Null, 3>(as).of<Before<RE>, 'before', Null, 3>('before').expr(),
                  nil,
                ),
              ),
            ),
          ),
        ),
      )<BeforeHKT<O>>(at),
    ).stages
}
