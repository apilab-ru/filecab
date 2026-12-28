# Specifications

Read the document that owns the topic. Linked details follow its rules. Requirements
describe target behavior, not implementation status.

## Start here

| Document                              | Owns                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------- |
| [Functionality](functionality.md)     | Release scope, user behavior, requirement IDs and acceptance scenarios |
| [Stack](stack.md)                     | Technology choices                                                     |
| [Conventions](conventions.md)         | Architecture, package boundaries and implementation patterns           |
| [Contributing](contributing.md)       | Workflow, code rules, formatting and spec format                       |
| [Development](development.md)         | Local setup, configuration, database and test commands                 |
| [Domain contract](domain-contract.md) | Shared models, identities, normalization, clearing and serialization   |

## Feature specifications

| Document                                           | Owns                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [Backend](backend.md)                              | API foundation and server-managed parser configuration                                |
| [Accounts and sessions](auth.md)                   | Google login, sessions and credential storage                                         |
| [Library API](library-api.md)                      | Owner library data and operations, public library, server backup                      |
| [Replication server](replication.md)               | Pull, push, change tracking and guest adoption                                        |
| [Local storage](local-storage.md)                  | Device persistence, recovery and client replication                                   |
| [Library UI](library-ui.md)                        | Layout, Settings, popup, library and catalog screens, cards                           |
| [Catalog](catalog-spec.md)                         | Provider-independent discovery, local search, import jobs, metadata, genres and cache |
| [Catalog posters](catalog-posters.md)              | Poster links, client selection, resolve route, poster worker and poster store         |
| [Library import](library-import.md)                | CSV import of entries of any category, format and duplicates                          |
| [Quick marking](quick-marking.md)                  | Website quick marking: screens, sessions, private decisions, queue and its data       |
| [External list sync](user-list-sync-spec.md)       | Manual export and import, jobs, privacy and deletion rules                            |
| [TMDB](integration-tmdb-spec.md)                   | Default film and TV adapter, partial import and updates                               |
| [Kinopoisk Dev](integration-kinopoisk-spec.md)     | Optional film and TV adapter, poster lookup and day budget                            |
| [Smotret Anime](integration-smotret-anime-spec.md) | Anime catalog adapter, import job and English descriptions                            |
| [Shikimori](integration-shikimori-spec.md)         | Personal-list adapter, OAuth and field mapping                                        |

## Roadmap

The [Roadmap](roadmap.md) lists planned architecture changes, known gaps, release verification and optional ideas.

## Screens

[Dark layout](screens/dark.png) · [Light colors](screens/light.png) · [Library cards](screens/library-cards.png) ·
[Light list](screens/light-list.png) · [Popup](screens/popup.png) ·
[Settings](screens/settings.png) · [Entry editor](screens/entry-editor.png) ·
[Catalog match dialog](screens/catalog-match-resolve-dialog.png) · [Website home](screens/home.png) ·
[Website home, mobile](screens/home-mobile.png) · [Public library](screens/public-library.png) ·
[Public libraries](screens/public-libraries.png) ·
[Popup, signed out](screens/popup-signed-out.png) · [Popup, strip closed](screens/popup-strip-closed.png) · [Popup, first run](screens/popup-first-run.png) ·
[Popup, sync paused](screens/popup-sync-paused.png) · [Popup, account menu](screens/popup-account-menu.png) ·
[Website home, signed in](screens/home-signed-in.png) ·
[Quick marking](screens/quick-marking/)

Figma: https://www.figma.com/design/jeP8zMiyIcu38cg9yhp2uD/Filecab?node-id=0-1&t=R5cz4jW1bEjVudbf-1

Use the supplied [SVG icons](../apps/extension/public/icons) and the
[Filecab logo](../apps/extension/public/wish-list-icon.png).
