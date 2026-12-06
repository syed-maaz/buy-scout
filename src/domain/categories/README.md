# Category contract

The generic Phase II layer.

- `types.ts` — `BuyingBrief`, `AnyListing`, `CategoryPack`, `GenericEvaluation`.
- `car.ts` — car pack; wraps the existing deterministic car evaluator.
- `registry.ts` — `getCategoryPack` / `listCategoryPacks`.

A pack must expose a default brief, onboarding questions, an optional `validateHard`
function, and a deterministic evaluator. `validateHard` is the safety boundary: unknown or
typo'd hard criteria must be rejected, never interpreted as "any".

Rules stay global: unknown is not a rejection, hard failures force `reject`, and models
never decide a verdict.
