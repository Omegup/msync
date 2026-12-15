# Group chains: multi-group before merge

This note explains the uncommitted work in the workspace, compared with `HEAD` (`b29cbd5 improve type safety`): what a group chain is, how the public API changed, which types were added and why, and how the pipeline is built. Several helpers that this work relies on are already committed in `b29cbd5`; they are listed at the end so the picture is complete.

Files touched (uncommitted):

| File | What changed |
|---|---|
| `lib/aggregate/group/chain.ts` (new) | `GroupStep`, `GroupChain`, `$groupChain`, `$groupStep`, `finish` |
| `lib/aggregate/group/utils/sub-group.ts` | `toParts` split out; `subGroup` now groups once and applies each field's `map` |
| `lib/aggregate/group/utils/sub-merge.ts` | Works from a merge bag instead of accumulators; honest document types; reserved `deletedAt` |
| `lib/aggregate/group/$group-merge.ts` | `$groupMerge` is now `finish(subGroup, mergesOf, …)`; re-exports the chain API |
| `lib/aggregate/group/index.ts` | Exports `$groupChain`, `$groupStep`, `GroupChain`, `GroupStep` |
| `lib/types/accumulator.ts` | `FieldMerge`, `FieldMergeHKT`, `Merges`, `GroupSrc`; `DeltaAccumulator` gains `G`, `map`, `src` |
| `lib/accumulators/index.ts` | `$countDict*` are two-group chains; `$pushDict`, `$keys`, `$entries` are native expressions; `$accumulator` removed |
| `lib/aggregate/$merge.ts`, `lib/aggregate/$upsert.ts` | `getWhenMatched` takes the merged type directly; subset markers are typed on the target |
| `README.md`, `docs/guide.md`, `docs/tutorial/group.md` | Describe the chain and the new `$countDict` call shape |

## 1. The problem

Before this work, every grouped sink had exactly one shape:

```text
Delta<T> ──► toParts ──► $group by key ──► merge into target
```

`$groupMerge` (and `$group` / `$groupId` on top of it) took a bag of delta accumulators, ran **one** `$group`, and merged the result into the target collection. Each accumulator was `{ group, merge }`: `group` accumulated one source part, and `merge` combined a stored value with a new one.

That works for `$sum`, but not for a count per key such as `$countDict`. Counting tags per product needs one row per `(product, tag)` before it can build the per-product map. With a single group, the only way was MongoDB's `$accumulator` running JavaScript (`lang: 'js'`): slow, untyped inside, and not available on every deployment.

## 2. The idea: N groups, then one merge

A group chain is:

```text
group₁ ──► group₂ ──► … ──► groupₙ ──► merge
```

Each step contributes two things:

1. **stages** that reshape or regroup the stream;
2. **merge functions** for the fields that step has finished (`field → merge fn`).

The merge functions **accumulate** across steps. The final merge is the same `subMerge` as before, fed the combined bag. There is no intermediate representation and no compiler: it is `$groupMerge` with a longer left-hand side.

```mermaid
flowchart LR
  P[Delta stream] --> G1[group step 1]
  G1 --> G2[group step 2]
  G2 --> M[merge into target]
  G1 -. merge fns .-> B[merge bag]
  G2 -. merge fns .-> B
  B --> M
```

### The one rule: one key per step

A `$group` stage has a single `_id`. Every field still flowing through a step is grouped by that key. So:

- `group by {grp, k}` with a ±1 sum, then `group by grp` into a map: fine. That is `$countDict`.
- `group by grp` with `$sum(spend)`, then merge: fine. That is `$sum`.
- `group by grp` with `$sum(spend)`, then `group by {grp, k}`: wrong. After the first group the per-key rows are gone.

That is why `$sum` and `$countDict` can't share a chain: they need different keys at the first step. To fill both fields on the same target, use two sinks (two runners writing the same collection).

## 3. Public API

### 3.1 New: the chain

```ts
// One group over source parts (same as $groupMerge's group), returning a chain.
$groupChain(id, { total: ['total', $sum(...)] })
  // Optional extra steps over the current grouped document.
  .group($groupStep(nextId, accumulators, merges))
  // Exactly one terminal merge.
  .mergeId(target, extra)             // like $groupId: the group key is the target _id, no insert
  .mergeGroup(target, extra, prefix)  // like $group: key in _grp, insert when missing
  .mergeInto(out, gid, extra, prefix) // general form: choose the key field and insert/discard/fail
```

- `$groupChain(id, bag)` takes the same accumulator bag as `$groupMerge` and runs the first group.
- `$groupStep(id, accumulators, merges)` is a later group. Its accumulators are ordinary MongoDB accumulators over the current grouped document (not source parts), plus the merge functions for the fields it finalizes.
- `.group(step)` appends a step. The step's input must be the chain's current document, and its output must still contain every field already in the merge bag (see `Joined` below), so a later step can't silently drop a field that has a merge function.
- `.mergeId` / `.mergeGroup` / `.mergeInto` end the chain. They return a `StreamRunnerParam<Delta<T>, 'out'>` like every other sink.

### 3.2 Changed: `$countDict` and `$countDictArray`

Before (a field accumulator inside `$groupId`):

```ts
$groupId<Product, O<{ _tagCounts: Rec<string, number> }>, { _tags: Arr<string> }, Product & Model>(
  root<Product>().of('_id').expr(),
  { _tagCounts: ['_tagCounts', $countDict(root<Tagged>().of('tagName').expr())] },
  products,
  { _tags: ['_tags', $keys(...)] },
)
```

After (a chain of its own):

```ts
$countDict('_tagCounts', root<Tagged>().of('tagName').expr())
  .chain(root<Product>().of('_id').expr())
  .mergeId<{ _tags: Arr<string> }, Product & Model>(products, {
    _tags: ['_tags', $keys(root<O<{ _tagCounts: Rec<string, number> }>>().of('_tagCounts').expr())],
  })
```

- The field name moved into `$countDict(field, expr)` because the helper builds the whole two-group chain and must name the stored field.
- `.chain(id)` picks the group key and returns a `GroupChain`.
- `expr` is now `Expr<K, D>` (and `Expr<Arr<K>, D>` for `$countDictArray`) instead of `Expr<AddO<K>, D>`. The key type flows through to the stored `Record<K, number>`, and keys are used as given: a value typed `string` must already be a string, and nothing converts it.

### 3.3 Changed: `$pushDict`, `$keys`, `$entries`

- `$pushDict(key, value)` is now built from native operators: `$push` in the group, then a `$reduce` fold. It used to be a JavaScript `$accumulator`.
- `$keys(map)` is `$map` over `$objectToArray`, typed `Expr<Count<K>> → Expr<Arr<K>>`.
- `$entries(map)` is a `$reduce` over the record's entries, typed `Expr<Dict<V>> → Expr<Arr<{ k: string; v: AddO<V> }>>`.
- `$accumulator` (JavaScript accumulators) is removed.

### 3.4 Unchanged call shape: `$group`, `$groupId`, `$groupMerge`

They keep their signatures. Internally, `$groupMerge` is now `finish(subGroup(…), mergesOf(…), …)`, i.e. a one-step chain. Two visible differences:

- **`deletedAt` is reserved**, alongside `_id` and `touchedAt`. A grouped field or an extra field can no longer be called `deletedAt`, because the merge writes that field itself (insert and discard markers). Before, such a field would have been overwritten silently.
- The collection types for the target (`SubMergeOut` and the types under it) now describe exactly what the merge writes (section 5).

### 3.5 Changed: `$mergeId`, `$simpleMergePart`, `$mergePart`

These now require the target type to declare the subset marker keys (the `ext` argument): `Out extends Model & ExtKeys<EEE>`. See section 5.4.

## 4. Types introduced and their intent

### 4.1 Accumulators (`lib/types/accumulator.ts`)

```ts
type FieldMerge<T, Ctx> = <D, C = Ctx>(a: Expr<T | N, D, C>, b: Expr<T, D, C>) => Expr<T, D, C>
interface FieldMergeHKT<C> extends HKT<unknown> { readonly out: FieldMerge<I<unknown, this>, C> }
type Merges<V, C = unknown> = Exact<V, FieldMergeHKT<C>>
```

- **`FieldMerge<T>`**: how to combine the stored value (`a`, may be null on first write) with a new value (`b`). This is the `merge` half of the old accumulator, now standalone, because a chain carries merge functions without the accumulators that produced them.
- **`Merges<V>`**: the merge bag, an exact `{ field: [field, mergeFn] }` map keyed by the stored fields `V`. It is what a chain accumulates and what `subMerge` consumes.

```ts
type GroupSrc<Doc, G, T, Ctx> = {
  group: Accumulator<Part<Doc>, G, Ctx>
  map: <D, C>(grouped: Expr<G, D, C>) => Expr<T, D, C>
}
type DeltaAccumulator<Doc, T, Ctx = unknown, G = T> = {
  src: <R>(consumer: <GG>(src: GroupSrc<Doc, GG, T, Ctx>) => R) => R
  group: Accumulator<Part<Doc>, G, Ctx>
  map: <D, C>(grouped: Expr<G, D, C>) => Expr<T, D, C>
  merge: FieldMerge<T, Ctx>
}
```

- **`G` (grouped value)** is new. `T` is the stored value; `G` is what the `$group` stage produces. For `$sum` they are equal. For `$pushDict`, `G` is the array of pushed items and `T` is the folded dictionary.
- **`map`** turns the grouped value into the stored value. It runs in a `$replaceWith` right after the group.
- **`src`** packages `group` and `map` with `G` hidden (an existential). A consumer can use both without knowing `G`, which is what a bag of heterogeneous accumulators needs. `G` is invariant (`map` reads it), so it has to stay attached to the value rather than be widened.

### 4.2 Grouping (`sub-group.ts`)

- **`StoredFields<Doc, Bag>`** and **`GroupedFields<Doc, Bag>`**: for a `const` accumulator bag, the stored type `T` and the grouped type `G` of every field. `subGroup` infers them from the bag itself, so each field keeps its own `G`.
- **`toParts<T>()`**: the existing part expansion (`after` as a new part, `before` as an old part, with the deleted flags), now a standalone stage so later code can reuse it.

### 4.3 Chain (`chain.ts`)

- **`GroupStep<In, Out, M>`**: `{ stages: RawStages<unknown, In, Out>; merges: Merges<M> }`. One step, plus the merge functions for the fields it finalizes.
- **`GroupChain<T, Grp, V>`**: the current stages from `Delta<T>` to `Rec<'_id', Grp> & V`, the accumulated `Merges<V>`, and the methods `group`, `mergeGroup`, `mergeId`, `mergeInto`.
- **`Joined<A, B> = B & Omit<A, keyof B>`**: the document after a step: the step's new fields `B` override the old ones. `.group` requires the step's output to be `Rec<'_id', NGrp> & Joined<V, NV>`, so every field with a merge function is still present.
- **`Fields<VV, GG> = Omit<VV, Reserved | GI<GG>>`**: the fields the merge copies; the reserved fields and the group key are owned by `finish`.

### 4.4 Merge (`sub-merge.ts`)

- **`Reserved = '_id' | 'touchedAt' | 'deletedAt'`**: fields the merge writes itself. Grouped and extra fields exclude them.
- **`Stamp<GG> = Omit<TS & ID, GI<GG>>`**: what the merge adds to a new document: `touchedAt`, and `_id` only when the group key is stored elsewhere. When the key field is `_id` (`$groupId`, `.mergeId`), `_id` is the group key and is not regenerated.
- **`StrictReady = V_Grp & O<Stamp<GG>> & O<Extra>`**: the document about to be merged: the grouped fields under the key field, the stamp, and the extra fields.
- **`InsertReady = StrictReady & O<ND>`** and **`DiscardReady = StrictReady & O<IsDeleted>`**: the same document after the insert marker (`deletedAt: null`) or the discard marker (`deletedAt: now`).
- **`Touched` / `TouchedInsert`**: what the when-matched branch sets on an existing document: the extra fields and `touchedAt`, plus `deletedAt: null` in insert mode.
- **`Matched<Out, VV, GG, X> = Replace<Replace<Out, V>, X>`**, **`MatchedKeep`**, **`MatchedInsert`**: the existing document after the merge functions (`Replace<Out, V>`) and then the `Touched*` fields.
- **`SubMergeInInsert` / `SubMergeInDiscard` / `SubMergeInFail`**: what each mode writes to the target collection: the old document, the matched result, and (insert and discard) the new document.

### 4.5 Merge helpers (`$merge.ts`)

- **`ExtKeys<EEE>`**: the subset marker keys, optional with `unknown` values. Documents outside the subset may lack them or hold other values.

### 4.6 Accumulator internals (`lib/accumulators/index.ts`)

| Type | Shape | Used by |
|---|---|---|
| `Count<K>` | `O<PRRec<K, number>>` | stored `$countDict` map |
| `KeyId<Grp, K>` | `{ g: Grp, k: K }` | first `$countDict` group key |
| `SumRow<Grp, K>` | `{ _id: KeyId, n: number }` | first `$countDict` group output |
| `PairRow<K>` = `Kv<K, number>` | `{ k: K, v: number }` | pushed pairs in the second group |
| `Pushed<Grp, K>` | `{ _id: Grp, rows: PairRow[] }` | second group output |
| `CountPair<K>` | `{ k: K, d: number }` | count deltas folded by `merge` |
| `PushItem<V>`, `Sides<V>`, `Dict<V>` | item with `old` flag; `{0: added, 1: removed}`; map of sides | `$pushDict` |

## 5. Technical walkthrough

### 5.1 One group: `subGroup` and `mergesOf`

```text
Delta<T>
  └─ toParts              Part<T> rows: { v, old, deleted }
  └─ $group by id         one accumulator per field  → { _id, field: G }
  └─ $replaceWith         { _id, field: map(G) }     → { _id, field: T }
```

- `$group_` receives `mapBag(args, d => [k, d.group])`, one accumulator per field.
- `groupDoc` builds the replacement document with `mergeObjects(field({ _id }), field(stored))`, where `stored` is `mapBag(args, (d, k) => [k, d.map(row.of(k))])`.
- `mergesOf(args)` is `mapBag(args, d => [k, d.merge])`: the step's merge bag.

`mapBag` (committed) maps a `{ key: [key, value] }` bag while keeping each key's own value type. That is what lets every field keep its own `G`.

### 5.2 The chain: `groupChain`, `fieldMerges`, `finish`

- `.group(step)` concatenates the stages (`concatStages`) and combines the bags (`spread(merges, step.merges)`, the step's functions win).
- The terminal methods call `fieldMerges(merges, gid)`, which drops the merge functions of the reserved fields and the group key (`omitExact`, committed), then `finish`.
- `finish` adds one stage, `copyWithGroupId`: it renames the group key from `_id` to `gid` (`_grp`, `_id`, or a custom field) and copies the merged fields. That is `mergeObjects(field(fields), field(map1(gid, $_id)))`. Then it calls `subMerge`.
- `finish` also builds the teardown: `$unset` the merged and extra fields on the target; in insert mode, also set `deletedAt` and `touchedAt`.

### 5.3 The merge: `subMerge`

```text
V_Grp (key field + grouped fields)
  └─ ready      $replaceWith $mergeObjects(root, Stamp, Extra)
  └─ marker     insert: deletedAt: null   discard: deletedAt: now   fail: none
  └─ $merge on gid
       whenNotMatched: insert | insert | fail
       whenMatched:
         { old, merged: old }
         merged ← apply merge fns with $$new (first run: take $$new as is)
         merged ← set Extra + touchedAt (+ deletedAt: null in insert mode)
         getWhenMatched: write merged only if it differs from old
                         (and, with a subset check, only if old is deleted or in the subset)
```

`getWhenMatched` now takes the merged document type `Merged` directly, and its input is `Rec<'old', Out> & Rec<'merged', Merged>`. It used to take a patch `P` and assume the merged type was `Replace<Out, P>`, which forced the merge to describe its result in a form it didn't really have.

### 5.4 The merge helpers' subset markers

`$mergeId`, `$simpleMergePart` and `$mergePart` accept `ext`: constant marker fields that identify which documents in the target belong to this stream. Matched documents are only overwritten if every marker matches, and teardown filters on them. The target type now has to declare those keys (`ExtKeys<EEE>`), so the check is a typed `root.of('old').of(k)`. Before, it was `.of(k as never)`.

### 5.5 `$countDict` and `$countDictArray`

```text
Delta<D>
  └─ toParts
  └─ $group by { g: id(v), k: key(v) }    n: $sum(deleted ? 0 : old ? -1 : +1)
  └─ $group by g                          rows: $push { k, v: n }
  └─ $replaceWith                         { _id, [field]: $arrayToObject(rows where v ≠ 0) }
merge(a, b): fold the pairs of b into a with $reduce; $setField the new count, $unsetField when it reaches 0
```

`$countDictArray` first replaces each part with `{ g, ks, d }` and unwinds `ks`, then groups the same way.

The result is a `GroupChain<D, Grp, Rec<F, Count<K>>>`, returned by `.chain(id)`.

### 5.6 `$sum` and `$pushDict`

- `$sum`: `group` is `$sum` of the signed contribution (0 when deleted, `-v` for an old part, `v` for a new part), `map` is the identity, and `merge` adds.
- `$pushDict`: `group` pushes `{ k, v, old }`, or null for a deleted part. `map` folds the items into `{ [k]: { 0: added, 1: removed } }`, where an add cancels a matching remove and the reverse. `merge` turns the stored dictionary back into items and folds them into the other value.

## 6. Type-safety work in this task

The goal was no `any`, no `as unknown as`, and no unchecked casts. Where a cast hid a real mismatch, the types were changed rather than the cast moved.

- **`subMerge` casts removed.** The ready document claimed `_id: string` even when the key field was `_id` and held the group key. It also claimed fields it didn't set. The matched document claimed `Model` although `touchedAt` / `deletedAt` were written as untyped extra properties. Each document type is now exactly what its stage builds (section 4.4).
- **`deletedAt` reserved**, because the markers write it and a grouped field with that name would be overwritten.
- **`asExpr` / `asExprRaw` only in `lib/expression`** (plus the field layer). Raw operator constructors are primitives whose signatures hold for every type argument. Business code builds expressions from them. (The primitives themselves are committed; their uses in the files above are uncommitted.)
- **Typed field access.** The new folds read and write record entries with the typed `$getField` / `setField` / `unsetField`. Nothing reads a field the type doesn't declare, and nothing converts values to strings.
- **Subset markers typed on the target** (section 5.4); this removed `.of(k as never)` from `getSubsetMatchForExt`.
- **No JavaScript accumulator.** Removing `$accumulator` also removed the untyped `init` / `accumulate` / `merge` function bodies that were sent as strings.

## 7. Known limitations

- **`$pushDict` inside `$group` / `$groupId` doesn't type-check.** Their `args` are typed `DeltaAccumulators<T, V>`, whose HKT fixes `G = T`. `$pushDict`'s grouped type (an array of items) differs from its stored type (a dictionary). It does work in `$groupChain`, which infers each field's `G` from a `const` bag. The fix is to type `DeltaAccumulators` with `G` hidden, which is what `src` is for, but that isn't done yet. The guide currently says `$pushDict` works "inside `$group` / `$groupId`".
- **`mergeObjects` is typed `T1 & T2`**, which is only accurate when the two documents' overlapping keys have compatible types. Every use here has disjoint or compatible keys, except one: the `foldKeys` stage in `$countDict` assumes the field name is not `'_id'`.
- **One key per step.** `$sum` and `$countDict` can't share a chain (section 2).
- **MongoDB version.** The native replacements use `$getField`, `$setField` and `$unsetField`, which need MongoDB 5.0 or later.
- **Not run against MongoDB.** `pnpm exec tsc --noEmit` passes. The repository has no test script, and the pipelines have not been executed.

## 8. Already committed (`b29cbd5`) and used here

- `mapBag` (`lib/utils/map-bag.ts`) and `omitExact` (`lib/utils/map-object.ts`).
- Expression primitives `$emptyRecord`, `$recordToArray`, `$recordFromArray` (`lib/expression/array.ts`), and the expression helpers in `lib/expression/logic.ts`.
- `aggregate` now requires the pipeline to read the collection's own document type.
- `boot.ts` step 4 builds a real `Delta<T>` from the snapshot (`before` defaulted to null, `deleted` flags set to null).
- `$lookupDelta` types its null-key sentinel as `string` instead of `S`.
