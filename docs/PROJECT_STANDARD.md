# Project Standard

**Train hard, perform with confidence.**

## Principles

- **KISS – Keep It Simple:** Start with the smallest design that meets the essential need. Add complexity only when there is a clear benefit.
- **Privacy by Design:** Keep the core workflow local, minimize stored data, use synthetic material for testing, and review what leaves the project before publication.
- **Security by Design:** Limit exposure, define trust boundaries, check regressions, and state what the controls do and do not protect.
- **Evidence-based decision-making and #TrueMode:** Tie claims to a build and test setup. Distinguish verified results, reported observations, and assumptions. Document failures and uncertainty as clearly as successes.

## Roles and accountability

| Role | Responsibility |
|---|---|
| Product Owner — Human | Owns product vision, requirements, priorities, and risk acceptance. Makes final deployment and publication decisions. |
| Product Manager — AI-assisted | Supports planning, coordination, critical review, decisions, and quality governance. Keeps open issues and decisions visible. |
| Engineering Agent — AI-assisted | Implements approved changes, runs tests, and produces technical documentation and reports. Flags blockers and limitations. |

Human decision-makers remain accountable. AI assistance can evaluate evidence and make recommendations; it does not authorize releases, accept risks, or replace human oversight.

## Working agreement

1. Define the outcome, acceptance criteria, essential scope, and fallback before building.
2. Develop incrementally. Review changes against the agreed scope and use controlled change requests for exceptions. Freeze features before deployment.
3. Run automated regression and security checks appropriate to the change. Use synthetic data and follow up with physical device acceptance on the intended setup. Keep the results attached to the build that was tested.
4. Use explicit release gates: review the published scope, validate the operating instructions, review unresolved risks, and obtain human approval. Keep public documentation aligned with the actual public release.
5. After deployment, review what happened, capture transferable lessons, and check that event data was cleaned up. Use the retrospective to adjust the next project's checklist.
