# Filecab

[![API deployment](https://github.com/apilab-ru/filecab/actions/workflows/deploy-api.yml/badge.svg?branch=master)](https://github.com/apilab-ru/filecab/actions/workflows/deploy-api.yml)
[![Web deployment](https://github.com/apilab-ru/filecab/actions/workflows/deploy-web.yml/badge.svg?branch=master)](https://github.com/apilab-ru/filecab/actions/workflows/deploy-web.yml)

**A personal watchlist for anime, films and TV series — as a Chrome extension and a website.**

Save a title from any page in one click, track status, progress and rating, and keep the
library in sync between devices. The extension works fully offline; signing in with Google
adds cloud sync and a website with the same library.

Extension: https://chromewebstore.google.com/detail/poiackckjbminlmppejhfkmjkfpfegkd

Suite: https://filecab.apilab.ru

<div style="display: flex">
    <img src="specs/screens/light.png" height="300">
    <img src="specs/screens/popup.png" height="300">
</div>

## Highlights

- **One-click capture.** The extension reads the open page and suggests the matching catalog entry.
- **Offline first.** The extension stores the library locally and syncs it when you link an account.
- **Conflict-safe sync.** Versioned changes, conflict detection and Undo — no silent data loss.
- **Catalog integrations.** Kinopoisk, Smotret Anime and Shikimori metadata; import and export of personal lists.
- **Import and backup.** CSV import with duplicate detection; JSON backup and restore.
- **Public library.** Share your list by username.
- **English and Russian** interfaces, dark and light themes.

## Tech stack

| Area      | Technology                                                   |
| --------- | ------------------------------------------------------------ |
| Language  | TypeScript (strict)                                          |
| Frontend  | React, Vite, Base UI, SCSS, Zustand, TanStack Query, i18next |
| Extension | WXT, Chrome Manifest V3, RxDB + Dexie (IndexedDB)            |
| Backend   | NestJS, PostgreSQL 17, Prisma, Google OAuth, OpenAPI         |
| Tooling   | Nx + pnpm monorepo, Vitest, Playwright, Storybook, ESLint    |

Full list: [Stack](specs/stack.md).

## Repository

| Path                 | Contents                                      |
| -------------------- | --------------------------------------------- |
| `apps/web`           | Website                                       |
| `apps/extension`     | Chrome extension                              |
| `apps/api`           | REST API and database                         |
| `packages/library`   | Shared screens and application logic          |
| `packages/ui`        | Shared UI primitives and styles               |
| `packages/contracts` | Framework-independent models and domain rules |

## Engineering

- **Spec-driven development.** Every feature starts as a written [specification](specs/index.md) with testable requirements.
- **Tested end to end.** Unit, contract, PostgreSQL integration and real-Chromium browser tests.
- **Secure by design.** HttpOnly session cookies, token rotation with replay detection, CSRF protection and privacy-safe logging.
- **Enforced architecture.** An automated check keeps server code and secrets out of client packages.

## Product design & AI-assisted development

Filecab is an independently designed and developed product, with ownership of the entire development lifecycle — from defining requirements and exploring UX alternatives to implementation and testing.

The development workflow combines:

- **GPT** — exploring UX alternatives, generating visual concepts and refining product requirements.
- **Figma MCP** — transferring selected UI concepts into Figma for further refinement and design documentation.
- **Figma** — defining layouts, reusable components, interaction states and visual consistency.
- **Codex/Claude** — implementing features through specification-driven development, with human review and validation.

Product decisions, architectural trade-offs, usability, and implementation quality remain under human ownership.

[Explore the Figma designs](https://www.figma.com/design/jeP8zMiyIcu38cg9yhp2uD/Filecab?node-id=0-1)

## Quick start

Requires Node.js 22.12+, pnpm 12.16.1 and PostgreSQL 17.

```sh
pnpm install
cp -n apps/api/.env.example apps/api/.env
pnpm dev
```

Full setup, configuration and test commands: [Development](specs/development.md).
