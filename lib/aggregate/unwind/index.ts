import type { Arr, AsLiteral, O, Omit, Rec, RORec, doc } from '../../../types'
import { $map0 } from '../../expression'
import { mergeObjects } from '../../expression/array'
import { field, fieldM } from '../../expression/concat'
import { ctx, root } from '../../field'
import type { Before, Delta, DeltaStages } from '../../types'
import { $setEnvelopeId1, $unwind1 } from '../mongo-stages'
import { concatStages, link } from '../prefix'
import { $replaceWithDelta } from '../set/$set-delta'
import { $unwindDelta, joinIdOf } from './$unwind-delta'

export { $unwindDelta, joinIdOf, type JoinId } from './$unwind-delta'
type s = string

type LR<T, U> = doc & { readonly left: T; readonly right: U }
type TOf<TT, K extends string> = doc & Omit<TT, K>

/**
 * One row per array element. The envelope `_id` becomes `<row><middle><element>`.
 * The document keeps its own `_id`: use `$liftId` to copy the envelope's onto it.
 */
export const $unwind = <TT extends O, K extends s, U extends doc>(
  k: AsLiteral<K>,
  dict: RORec<K, 'key'> & RORec<'_id', 'id'>,
  middle = '.',
): DeltaStages<O & Omit<TOf<TT, K>, K>, TOf<TT, K> & Rec<K, Arr<U>>, TOf<TT, K> & Rec<K, U>> => {
  type T = TOf<TT, K>
  type In = T & Rec<K, Arr<U>>
  type Out = T & Rec<K, U>
  type Row = LR<In, U>
  const joinK = ['left', middle, 'right'] as const
  return {
    delta: link<Delta<In>>()
      .with(
        $replaceWithDelta<In, LR<In, Arr<Before<U>>>>(
          field({
            _id: ['_id', root<In>().of('_id').expr()],
            left: ['left', root<In>().expr()],
            right: [
              'right',
              // an element is its own envelope
              $map0<'item', U, Before<U>, In, unknown>({
                input: root<Rec<K, Arr<U>>>().of(k).expr(),
                as: 'item',
                expr: field<Before<U>, In, RORec<'item', U>>({
                  _id: ['_id', ctx<U>()('item').of<U, '_id', 1>('_id').expr()],
                  before: ['before', ctx<U>()('item').expr()],
                }),
              }),
            ],
          }),
        ),
      )
      .with($unwindDelta<'left', In, 'right', U>('left', 'right', joinK))
      .with(
        $replaceWithDelta<Row, Out>(
          mergeObjects<T, Rec<K, U>, Row>(
            root<Row>().of('left').expr(),
            fieldM<RORec<K, 'key'>, RORec<'key', U>, Row>(
              { key: root<Row>().of('right').expr() },
              dict,
            ),
          ),
        ),
      ).stages,
    raw: (f, id) =>
      concatStages(
        $unwind1<T, K, U>(k)(f),
        $setEnvelopeId1(
          id,
          joinIdOf(
            joinK,
            'left',
            id<Out>().expr(),
            f<Out>().of<Out, K, 1>(k).of<U, '_id', 1>('_id').expr(),
          ),
        ),
      ),
  }
}
