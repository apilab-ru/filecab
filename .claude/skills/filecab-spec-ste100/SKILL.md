---
name: filecab-spec-ste100
description: How to write and change Filecab specs in specs/ with ASD-STE100 and the repository spec format. Use when you write or edit any file in specs/, including plans.
---

# Filecab spec writing

`specs/contributing.md#specification-format` owns these rules.

## ASD-STE100

- Short sentences: at most 20 words in a procedure step, 25 in a description.
- One instruction in each sentence. Active voice. Present tense for rules.
- Use one word for one meaning. Do not use synonyms for the same thing.
- Do not use slash lists such as "edit/delete". Write "edit or delete".
- Use "must" only where the spec format needs it. Requirements are mandatory unless marked optional.

## Format

- A feature spec starts with Purpose, then Requirements, then Verification. Short headings.
- Each file has one responsibility. Link to shared rules. Do not repeat them. `specs/index.md` lists the owners.
- A shared spec states general rules only. A feature spec owns all of its feature: routes, data, catalog fields, device collections, jobs, admin controls, provider use and lifecycle.
- A feature changes a shared spec only to change a shared rule, or to add one row to the navigation (NAV-02, NAV-07) or to the request limit shares of a provider. See `specs/contributing.md#feature-specs-and-shared-specs`.
- Write short, testable rules. Use tables for mappings, limits and comparisons.
- Keep requirement IDs. Update links when headings move.
- Technologies go in `stack.md`. Engineering rules go in `conventions.md`. Product behavior goes in `functionality.md`. Provider differences go in integration specs. Gaps and ideas go in `roadmap.md`.
- No dated investigation logs. Keep only the resulting rule. Evidence goes in the pull request.
- Label assumptions and open decisions. Do not resolve conflicts silently.
- Fixtures do not prove live provider availability.
