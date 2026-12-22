import type { ID, RORec, Rec, doc } from '../../../types'
import { mergeObjects } from '../../expression/array'
import { field } from '../../expression/concat'
import { root } from '../../field'
import type { BA, Delta, DeltaStages } from '../../types'
import { $setDocId1, type SetOut } from '../raws'
import { $replaceWithEach } from './$replace-with-each'

/** Copy the envelope `_id` onto the document, which gives each row of a `to: 'many'` lookup or an unwind its own `_id`. */
export const $liftId = <T extends doc>(): DeltaStages<SetOut<T, ID>, T, T> => ({
  delta: $replaceWithEach<T, T>(<K extends BA>(side: K) =>
    mergeObjects<T, ID, Rec<K, T> & Delta<T>>(
      root<Rec<K, T>>().of<RORec<K, T>, K, 1>(side).expr(),
      field<ID, Delta<T>>({ _id: ['_id', root<Delta<T>>().of('_id').expr()] }),
    ),
  ),
  raw: (f, id) => $setDocId1(f, id<T>().expr()),
})
