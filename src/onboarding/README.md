# Onboarding

`build.ts` turns the Phase II first-run answers into a category-neutral `BuyingBrief`.

- `validateOnboardingAnswers` — step-level validation; also invokes the category pack's
  hard-criteria validator.
- `buildOnboardingBrief` — merges pack defaults with answers and derives the all-in budget.
- `mergeOnboardingAnswers` — resumable partial answers.

The browser wizard is not implemented yet. The CLI is:

```bash
npm run onboard -- --category bicycle --zip 69168 --radius 50 \
  --purchase 800 --reserve 150 \
  --hard '{"type":"trekking","frameSizeCm":54,"wheelSizeInch":28,"brakes":"disc","condition":"used"}'
```

No fetch is started by onboarding.
