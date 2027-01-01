# Quick marking

## Purpose

Quick marking lets a person add everything that they already watched to the library, fast.
It shows well-known titles as posters. One tap marks a standalone film in Grid. A score is optional.
The description of each title is one tap away.

This document owns the screens, the states, the texts and the behavior of quick marking.
It also owns the data that quick marking needs. It is the input for the mockups and the implementation.
[Library UI](library-ui.md) owns the shared layout and controls.

Swipe thresholds, ranking weights and API names are proposals for validation.

## Requirements

### Scope and terms

Website only, mobile first. Only signed-in users can mark films, TV series and anime. A guest sees the navigation item and, on a `/mark/{category}` page, the [guest state](#states). Group anime franchises only. No onboarding questions, AI features, new import formats or themed collections. Keep the existing extension unchanged.

| Term       | Meaning                                                                    |
| ---------- | -------------------------------------------------------------------------- |
| Queue      | Ranked eligible items for one category and filter combination              |
| Item       | One standalone title or one anime franchise                                |
| Session    | Up to 40 items in a fixed order, shared by Grid and Cards                  |
| Batch      | The items on one Grid page, four on mobile                                 |
| Decision   | A library action, Not seen, Don't remember or a resolved franchise         |
| Unanswered | No decision yet. Scrolling past an item leaves it unanswered.              |
| On air     | At least one episode released and the series still in production or airing |

### Entry points

Quick marking is an item of the main navigation on the website.

| Place           | Control                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| Desktop sidebar | Mark watched, after Catalog, with an icon                                                                       |
| Mobile tab bar  | Mark, after Catalog, with the same icon. The tabs are Library, Catalog, Mark and Settings.                      |
| Empty library   | Primary button "Mark what you watched", with one sentence of explanation. It opens the category of the library. |

- The route is `/mark/{category}`. The URL keeps the period and the view.
- The item is current on the grid, Cards and both private lists.
- The library with entries has no other button for quick marking.
- In the empty library, a second line links to the catalog: "Or find a title in the catalog". The library search cannot find new titles.
- The extension does not show the item.

### Screen structure and filters

- Keep the library header, category control and navigation. Mobile uses the bottom tabs and segmented category control at widths up to 600 CSS px. Desktop uses the sidebar and category tabs.
- Mobile offers Grid (default) and Cards. Desktop uses Grid. Opening a Cards link on desktop or widening the window preserves the session.
- Put Skipped and Don't remember in the Filters panel. Select one list or Titles to mark. Show the selected value in the filter bar. Keep the queue filters when the person opens or leaves a list. The list uses the current category.
- Use compact filter buttons on desktop. Use larger buttons for a coarse pointer.
- Keep Undo and progress visible in both marking views. Reserve space for fixed controls.
- Keep category, period, genre, country of production and view in the URL. A change of filters pauses the current session. Returning to the same filters resumes it. A view change never creates a session.
- Genre and production country are optional. Use the catalog genres and the `productionCountries` of the [catalog fields](#catalog-fields). Anime has no production country, so the Anime category does not show the Country filter. Apply both filters together when both are selected. A franchise matches if a single released member matches both. Use the franchise year for the period.
- The server keeps the queue position of each owner for each filter combination. A fresh session starts at the next eligible item and wraps before declaring the queue exhausted.

### Period

- Chips: All years, 2020s, 2010s, 2000s, 1990s, 1980s, 1970s and Earlier. All years is the default.
- A tap on a decade selects it and shows a second row with its years. The first chip of this row is the complete decade, for example "All 1990s". It is the default.
- A period change resumes that period or starts a new session.
- An anime franchise belongs to the year of its first released series.

### Eligibility and session lifecycle

- Retain the [ranking rules](#order-of-titles). Cap the base queues at 10,000 films, 3,000 TV series and 1,500 anime items. Other titles remain searchable in Catalog.
- Exclude unreleased, adult, music and promo items and titles without viewers. Exclude every existing library status, including Planned, plus both private lists. Apply eligibility to groups as specified under [Anime franchises](#anime-franchises).
- Take up to 40 unique eligible items after filtering and ranking. Continue through cursor pages to fill the session. Use the actual total for a short final session. Freeze item keys, member IDs and order. Keep resolved items in place until the session ends.
- Progress counts resolved items once each, including Don't remember. A franchise counts once even when it creates several entries. Show library additions separately from progress. Never count an unanswered or failed operation as resolved.
- Store processed keys. When switching views or resuming, target the first unanswered item in frozen order. Grid opens its containing batch. Cards anchors to that row. If all are answered, keep the current row or panel and let Next open the next session. Explicit review can scroll back without changing decisions.
- A session that opens or resumes never shows an item that the library already has. The device removes each title with a library entry, and each franchise with a library member, unless this session added the entry. The Undo records of a removed item go with it. When no item stays, the device starts a new session.
- A new session also leaves out each item with a private decision on this device, because the server can get the decision later than the request.
- While a session is open, an external change that resolves a frozen item updates its label in place and excludes it from bulk actions. The next open removes the item. Recheck eligibility before writes. Never overwrite a synced decision silently.
- Leaving, reloading, changing filters, scrolling and switching views never skip or finish. Resume the unfinished session locally. Before finishing, resolve any pending failures or explicitly leave those items unanswered for a future session.
- Do not show a summary after a session. Next after the last item finishes the session and opens the next session of the same filters at once. Move the focus to its first item. When no title is left, show the [end of the period or the category](#states).
- The Undo records go with the finished session. A title that the last Next skipped stays in the Skipped list, where the person can restore it.

### Grid

- At 390 × 844 show four large posters in two columns and two rows. Fit both rows above the action bar and navigation. Use compact filters and scale the 2:3 artwork to fit. Preserve readable names and year. At larger text sizes or shorter heights allow scrolling. Never clip controls or cover the last row.
- Desktop uses as many complete rows and columns as fit. A poster is at most 144 × 216 CSS px. Keep page boundaries stable during interaction. A partial final page has no filler titles.
- Reserve two lines for each title, so the years of one row align. Cut a longer title with an ellipsis. A tooltip shows the full title.
- Keep the bar with Next at the bottom of the window, at the full width of the content area. The titles scroll above it.
- Use a title fallback when artwork is absent.
- Show a translucent overlay on an unanswered poster when the pointer is over it. Put Seen on the left half and Not seen on the right half. Keep Details and the status button above the overlay. Hide the overlay when the pointer is over a control or the status menu is open.
- A tap on an unanswered standalone poster marks it as Seen. Show the current status in the top left. Put a check in the center for Seen and a cross for Not seen. A click on a mark made in this session restores its prior state. A click on a mark from elsewhere opens details.
- Open the status menu on hover or activation. The menu for a standalone title offers No status, Planned, Watching, Watched, Dropped, Hidden, Not seen and Don't remember. No status restores a decision made in this session. Keep protected entries. On a franchise, offer the group actions.
- Details or long press opens the title panel. On an unanswered franchise, Seen opens the group panel. A tap on its poster opens the group panel when there is no mark to restore. Keep decisions editable in place. Do not prompt for a rating.
- Show the answered count for this batch and overall progress. Next shows how many unanswered items will be skipped. If rows require scrolling, take the user to the unseen rows before enabling bulk skip. Skip only eligible unanswered items on the current page. Exclude failed saves, pending edits, resolved groups and Don't remember.
- Next with no unanswered items just advances. At the end, check the entire session for earlier unanswered items and use the same review step as Cards. Show the actual skip count with Undo. A reversal of a batch skip returns to that page and preserves earlier marks.

### Cards

Reuse the library's horizontal card at full content width in a vertically scrolling mobile feed. Keep the poster on the left, title, alternate original title, year and a short description on the right. Remove empty status, progress and Unrated placeholders. A decision adds a badge without removing, reordering or collapsing the card. Tap for full details. Keep an always-visible overflow button for every action. The menu of a title also has Watching and Dropped, as in Grid.

- The card is a [variant of the shared card](library-ui.md#feature-additions). Keep the poster at the full card height, the poster fallback, the title and the year.
- Show the decision as the status badge on the poster. A decision does not change the card size or position.
- The overflow button replaces the trash button. A swipe gives the actions below, not Edit and Delete of the [mobile layout](library-ui.md#mobile-layout).

| Gesture  | Short swipe reveals     | Full swipe commits |
| -------- | ----------------------- | ------------------ |
| Right    | Seen, Rate              | Seen               |
| Left     | Not seen, Want to watch | Not seen           |
| Vertical | Scroll only             | No decision        |

- Lock to the dominant direction after initial movement. A short horizontal swipe reveals buttons only. A cancelled swipe or a tap outside closes the actions. Never execute two actions from one gesture.
- Prototype thresholds are 15% of row width to reveal and 50% to commit on release. Beyond the commit threshold, expand the primary action, show its icon and label, and hide the secondary action. Moving back below the threshold cancels the commit. Optional haptic feedback once per crossing. Test thresholds on real devices.
- On first use, briefly reveal the actions on one card with a dismissible inline hint. Respect reduced motion with a static hint. No blocking tutorial. Don't remember is in the menu.
- For a franchise, replace Seen and Rate with Choose titles. Full right opens the panel. Full left skips the group. A resolved card allows deliberate changes through its menu, with no automatic repeat swipe.
- Load rows progressively within the frozen session. At the end, show the number left unanswered. Offer Review unanswered or Skip remaining N. Review jumps to the first unanswered row. Bulk skip requires an explicit tap and never includes Don't remember. Once all items are resolved, offer Next titles to open the next session.

### Undo and retention

- Undo reverses the latest action and can be repeated without a count limit or timer during an unfinished session, including across batches, view switches and reloads. Keep the control available after any temporary notification disappears.
- Treat a bulk skip, a group selection command and a Rate action with its score as one operation each. Restore only the affected values, including prior status, progress, score and private decision. Undoing a later action leaves earlier ones intact. Revisit the affected item when necessary.
- Keep the ordered IDs and reversible changes locally only while the session is active or paused. On finalization discard the order, undo records and navigation state for that session. Retain current per-title and group outcomes and the queue position. No batch archive, session log, replay screen or synced action history.
- If a title has since been changed elsewhere, preserve the newer edit, explain the conflict and allow further Undo. Undo a queued offline write locally or send a compensating write if already replicated.
- Undo, a second tap on a mark, Not seen and Don't remember never remove an entry that has a newer status, progress or score from elsewhere, or that has an own title, a comment or a source. Explain the conflict and keep the entry. A synchronization without an edit is not a conflict.
- The message of a bulk skip shows only while the skip is the latest action. Its Undo reverses only this skip.

### Marking and episode progress

| Action                                                      | Library result                                              |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| Seen on a film or finished series                           | Watched (complete), full known episode count for a series   |
| Seen on an airing series or series of unknown release state | Watching (process), unknown watched episode count           |
| Want to watch                                               | Planned                                                     |
| Watching                                                    | Watching (process), unknown watched episode count           |
| Dropped                                                     | Dropped (drop), no watched episodes                         |
| Not seen                                                    | Private skipped decision                                    |
| Don't remember                                              | Separate private decision, excluded until restored or added |

Use a single watched episode count across the title. Preserve unknown as null, distinct from zero. Use null, not a missing field: the entry schema requires `progress`. The progress control shows an empty field and no progress bar for null. The + button sets 1. Never infer watched episodes from the release schedule. No progress prompt. The library filter Progress not specified finds Watching series with unknown progress. A later change to finished does not automatically complete an entry.

### Rating

- Show one poster, title, year, description and accessible 1–10 buttons. One choice saves and advances. Back revisits the previous title. Skip leaves the score empty for this run. Exit keeps saved scores. A failed write stays on the same item with Retry. Offer Open library at the end.
- Cards also offers Rate for an individual title. Apply Seen immediately, then open the shared [rating picker](library-ui.md#personal-rating-picker) for that same title. Closing without a number preserves the mark. An airing title stays Watching even when scored. Never erase an existing score on marking.
- A franchise has no score. The group panel, the group card and the group row have no rating control. No persistent score strip, group score or automatic score propagation. Rating an existing entry never changes its status or episode count.

### Rating mode

- In the own library, use the Unrated chip in the [common filters](library-ui.md#library-filters). Guests can use this filter on their local library.
- Rating mode shows the unrated Watched entries one at a time, on the website only. The address `/library/{category}?rate=watched` opens it. Use the [M20 mockup](screens/quick-marking/m20a-library-rating-run-mobile.png).
- Rating mode uses the main navigation and the category control of the library. The score buttons are 1 to 10, as in the [personal rating picker](library-ui.md#personal-rating-picker). A score saves with the current entry version.

### Library filters

These are [feature filter sections](library-ui.md#feature-additions) of the website library. Use the [M21 mockup](screens/quick-marking/m21-library-filters-incomplete-franchises-unknown-progress-mobile.png).

| Section    | Chip and help text                                                                             | Categories   | Matches                                                         | URL key                |
| ---------- | ---------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------- | ---------------------- |
| Progress   | Progress not specified. "Watching series without a known episode count. Not the same as 0."    | Anime, TV    | Watching entries with null progress. Progress 0 does not match. | `progress=unknown`     |
| Franchises | Incomplete franchises. "At least one title is in the library and a released title is missing." | Anime, Films | The entries of `GET /api/v1/library/incomplete-franchises`      | `franchise=incomplete` |

- The TV series category has no Franchises section, also when the M21 mockup shows it.
- Offline, the Franchises chip uses the last stored result. A guest does not see the Franchises section.

### Title panel

The title panel helps a person remember a title. It is a sheet at the bottom on mobile and a dialog on desktop.

| Part        | Content                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------ |
| Header      | The poster, the title, the original title, the year, the format, the status menu and Close |
| Facts       | The genres, the episode count of a series and the approximate provider rating              |
| Description | The full description. A long text scrolls inside the panel.                                |
| Actions     | Two buttons of equal width at the bottom: Seen as the main button, and Not seen            |

- The status menu is the same control as on a Grid tile, with the same items. It shows the current status or private decision. No status is available only for a mark made in this session.
- The description follows the fallback order of [LANG-03](functionality.md#10-english-and-russian). Without a description, show the localized empty text.
- Show the source line of the description. See [Attribution](library-ui.md#attribution).
- The panel uses the loaded title data. It opens at once and also works offline.

- Each choice saves immediately and closes the panel: Seen, Not seen and each item of the status menu. Retry also closes it. A failed save shows Retry on the item. In a private list, a failed save opens the panel again with Retry. Closing without a change leaves the item unanswered. Close, Escape, outside tap and swipe down return to the originating row at its prior scroll position and focus.

### Anime franchises

- Group related anime into one item using a stable franchise key. Display the most popular series artwork and name, with the year of the first released series for both display and filtering. If there is no series, use the earliest released member's year and offer individual selection only.
- A franchise with only one title, after the adult, music and promo items are left out, is a standalone title. It has the tile, the actions and the title panel of a title. An earlier private decision on the franchise, or a library entry of any item with its key, still excludes this title. When a second title joins later, the group can appear again, because a decision on one member does not hide a group.
- A group with any existing library member is already handled. Exclude it from fresh sessions even when incomplete. Selecting one member resolves the group immediately. Keep the panel open to select more. Never infer that the other members were watched or skipped. Removing the last membership reopens eligibility unless an explicit private group decision remains.
- Show a partial checkbox and a count with an explicit denominator, e.g. 2 of 4 series. Provide the library filter Incomplete franchises for groups with at least one library entry and at least one released member missing. New releases in a handled group are discoverable there.
- The Incomplete franchises filter is in the Anime and Films categories. A film franchise is a TMDB collection, for example Harry Potter. Films of one collection stay separate tiles in quick marking, and an entry of one film does not exclude the other films. TV series have no franchises.
- Use a bottom sheet on mobile and a dialog on desktop. Show the main description with More, then Series, Films, OVAs and specials in chronological order within each group. Collapse films and specials initially. Hide empty groups.
- The device groups the members by the `format` of their snapshots: `tv` goes to Series, `movie` to Films, and `ova`, `ona`, `special` and the other formats to OVAs and specials. A member with a null or `unknown` format goes to OVAs and specials. Seen all series never includes it.
- Rows show poster, title, format, year, status, On air when relevant and a checkbox. Tap a title for nested details with Back. Each released member without an entry and without a decision has a Not seen button in its row. Not seen saves immediately and shows the decision with Restore in the row. In the nested details, a choice of Seen, Not seen or Don't remember saves immediately and returns to the group. A failed save shows Retry in the row. Checking saves immediately. Unchecking a new selection restores its prior state. Protect pre-existing entries. Done closes the panel. Closing with no selections and no other decision leaves the group unanswered.
- Show Seen all series and Not seen any series in the same row. Both commands apply to eligible released series without an entry or an individual decision. Exclude announced works, films, OVAs and specials. Apply episode rules per series for Seen all series. Not seen any series sets a private Not seen decision on each applicable series. Close the panel as soon as the person selects either command. One Undo reverses the changes of the command.
- Want to watch targets the first released series. If there is no eligible series, open member selection. Do not show rating controls in the group flow.
- Not seen and Don't remember on the group store a group decision only. A decision on one member never hides the entire group by itself. Exclude individually skipped or deferred members from automatic selection and allow explicit restoration.

### Private lists

Skipped and Don't remember are separate category grids, newest decision first. Each shows Back, category, total, privacy text, Details and Restore. Restore clears the matching decision and returns an eligible item to the queue without forcing it ahead of the cursor. It does not change siblings. The lists do not show a title that is already in the library. When another device adds the title at the same time, its entry stays as it is. Seen in the details uses the release state of the title, as in a session. Neither list contributes to public library counts. Adding a member clears any conflicting private decision for that member and group.

### States

| State               | Grid and Cards                                                                                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading             | Skeleton tiles or a skeleton card with the same size. The controls stay.                                                                                                                             |
| End of the period   | "No more titles for this period", the number of marked titles, Next period and Open library                                                                                                          |
| End of the category | "You went through all titles", Next category and Open library                                                                                                                                        |
| Load failure        | The shared [load failure](library-ui.md#load-failure-and-sign-in-states) with Refresh                                                                                                                |
| Offline             | Loaded titles still accept marks. The next batch shows an offline message and Retry.                                                                                                                 |
| Session expired     | The shared "Sign in again" state                                                                                                                                                                     |
| Empty private list  | A short empty text for the selected list                                                                                                                                                             |
| Guest               | "Sign in to mark what you watched" and Sign in with Google, as the [shared sign-in states](library-ui.md#load-failure-and-sign-in-states) define. No marks, no queue request and no local decisions. |

### Texts

| Use                   | English                                                                        | Russian                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Screen title, sidebar | Mark watched                                                                   | Отметить просмотренное                                                                                   |
| Mobile tab            | Mark                                                                           | Отметить                                                                                                 |
| Guest                 | Sign in to mark what you watched                                               | Войдите, чтобы отметить просмотренное                                                                    |
| Empty library, text   | Tap the posters of titles you’ve watched.                                      | Нажимайте на постеры того, что уже смотрели.                                                             |
| Empty library, button | Mark what you watched                                                          | Отметить просмотренное                                                                                   |
| Empty library, link   | Or find a title in the catalog                                                 | Или найдите тайтл в каталоге                                                                             |
| Complete decade       | All 1990s                                                                      | Все 1990-е                                                                                               |
| View switch           | Grid, Cards                                                                    | Сетка, Карточки                                                                                          |
| Categories            | Anime, Films, TV series                                                        | Аниме, Фильмы, Сериалы                                                                                   |
| Periods               | All years, 2010s, Earlier                                                      | Все годы, 2010-е, Раньше                                                                                 |
| Grid buttons          | Next                                                                           | Далее                                                                                                    |
| Progress              | 12 of 40 answered · 2 will be skipped                                          | Ответов 12 из 40 · Пропустим ещё 2                                                                       |
| Decisions             | Seen · Not seen · Want to watch · Watching · Dropped · Don't remember          | Смотрел · Не смотрел · Хочу посмотреть · Смотрю · Брошено · Не помню                                     |
| Actions               | Rate · Undo · Restore · Review unanswered                                      | Оценить · Отменить · Вернуть · Вернуться к оставшимся                                                    |
| Swipe hint            | Swipe to see actions. Swipe all the way for Seen or Not seen.                  | Сдвиньте карточку, чтобы увидеть действия. Смахните до конца вправо, если смотрели, или влево, если нет. |
| Review                | Skip remaining 12 · 12 skipped                                                 | Пропустить оставшиеся 12 · Пропущено 12                                                                  |
| Lists                 | Skipped · Don't remember · Only you see this list                              | Пропущенные · Не помню · Только вы видите этот список                                                    |
| Next session          | Next titles · Open library                                                     | Следующие тайтлы · Открыть библиотеку                                                                    |
| Rating                | Rate watched · Skip · Back · No unrated titles left                            | Оценить просмотренное · Пропустить · Назад · Всё оценено                                                 |
| Filters               | Genre · Country of production · Progress not specified · Incomplete franchises | Жанр · Страна производства · Прогресс не указан · Неполные франшизы                                      |
| Group                 | Choose titles · Seen all series · 2 of 4 series                                | Выбрать тайтлы · Смотрел все сериалы · 2 из 4 сериалов                                                   |
| Series                | On air · Watching · Watched                                                    | Выходит · Смотрю · Просмотрено                                                                           |

Use localized plural forms and actual counts throughout.

### Accessibility

- Use a non-interactive container with sibling buttons for the main action, Details and menu. Use pressed state for a toggle only. A group opener is a button. Expose partial checkbox state in the panel.
- Include title and year in accessible names. Provide keyboard and tap equivalents for swipes. Use targets at least 44 × 44 CSS px. Keep focus visible at 200% zoom.
- Announce decisions, skips, undo, progress and failures. Move focus to the next batch's first item after Next. Keep focus on a changed row in Cards. Respect reduced motion and never rely on color alone.

### Order of titles

The base order uses the number of viewers, highest first. Equal values use the catalog ID.

| Category         | Number of viewers                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| Films, TV series | The Kinopoisk vote count. Without it, the TMDB vote count multiplied by the category factor.           |
| Anime            | The Shikimori list counts without the planned count. A franchise uses the highest value of its titles. |

- The category factor is the median of the Kinopoisk vote count divided by the TMDB vote count. Use the titles with both counts and at least 100 TMDB votes. Calculate it at each queue build.
- Do not use the provider popularity or the score for this order.
- Do not show the number of viewers to the user.

### Adaptive ordering in the first release

The server computes the order from the owner's outcomes at session creation only. Use known sequel relationships from the catalog and the share marked Seen by release decade. A film has as predecessors the earlier films of its TMDB collection, by release date. An anime title has as predecessors its Shikimori prequels (`prequelIds`). TV series have no sequel source and use the base order only, without the decade preference. Keep all filters and exclusions ahead of ranking. A missing relationship or sparse history falls back to base popularity. Never infer sequels from similar names. Do not group films or TV sequels into a single tile.

Proposed starting parameters for testing:

1. Reserve every other position for the highest remaining base-ranked item.
2. In the other positions prefer direct sequels of watched titles, then decades with a high Seen share. Use base rank and catalog ID to break ties. Remove duplicates across all positions.
3. Compute decade share from current Seen and Not seen outcomes only. Ignore unknown, deferred and Planned items. Smooth small samples with five observations at the overall share. With no evidence keep base order. No impression history is required.

## Data

### Catalog fields

`CatalogItem` gets these [feature fields](catalog-spec.md#feature-fields). They are not in the snapshot, so library entries and devices do not copy them.

| Field                 | Value                                                                                        | Source                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `tmdbVotes`           | The TMDB `vote_count`, or null                                                               | Each TMDB detail read and each discover row                                  |
| `kinopoiskVotes`      | The Kinopoisk `votes.kp`, or null                                                            | The [poster lookup](integration-kinopoisk-spec.md#poster-lookup)             |
| `shikimoriViewers`    | The sum of completed, watching, dropped and on hold, or null                                 | The [Shikimori job](#shikimori-job)                                          |
| `franchise`           | One key with its provider, for example `shikimori:naruto` or `tmdb-collection:1241`, or null | The Shikimori job for anime. The TMDB film `belongs_to_collection` for films |
| `prequelIds`          | The catalog IDs of the Shikimori `related` prequels, found by the `shikimori` reference      | The Shikimori job                                                            |
| `productionCountries` | The ISO 3166-1 codes of TMDB `production_countries`, or an empty list                        | Each TMDB detail read of a film or a TV series                               |
| `releaseState`        | `announced`, `airing`, `complete` or null                                                    | TMDB for TV series, Shikimori for anime                                      |
| `isAdult`             | Shikimori marks the title as censored or gives it the rating `rx`                            | The Shikimori job                                                            |

| Provider state                                                                                    | `releaseState` |
| ------------------------------------------------------------------------------------------------- | -------------- |
| TMDB `Ended`, `Canceled`; Shikimori `released`                                                    | `complete`     |
| TMDB `Returning Series`, `In Production`, `Pilot` with a past first air date; Shikimori `ongoing` | `airing`       |
| TMDB `Planned`, or no past first air date; Shikimori `anons`                                      | `announced`    |

- A refresh with a missing value keeps the stored value.
- A franchise groups the display of quick marking only. It never merges catalog items or library entries. See [Installment boundaries](catalog-spec.md#installment-boundaries).
- A catalog item has at most one `franchise` key. TV series have no key. Only anime franchises form one tile. A TMDB collection serves the Incomplete franchises filter and the film sequel order.
- Anime has no `productionCountries`.
- Catalog API responses do not include the vote counts and the viewer counts. `releaseState` and the franchise member IDs go only to the quick marking routes.

| Provider  | Read                                                                                                          | Field                                           |
| --------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| TMDB      | `vote_count` of each detail read and each discover row                                                        | `tmdbVotes`                                     |
| TMDB      | TV `status` and `first_air_date` of each TV detail read                                                       | `releaseState`                                  |
| TMDB      | Film `belongs_to_collection.id` of each detail read                                                           | `franchise` = `tmdb-collection:<id>`            |
| TMDB      | `production_countries[].iso_3166_1` of each detail read. An empty list keeps the stored list.                 | `productionCountries`                           |
| Kinopoisk | `votes.kp`. Add `selectFields=votes` to the [poster lookup](integration-kinopoisk-spec.md#poster-lookup).     | `kinopoiskVotes`                                |
| Shikimori | `franchise`                                                                                                   | `franchise` = `shikimori:<value>`               |
| Shikimori | `statusesStats`, `status`, `rating`, `isCensored`                                                             | `shikimoriViewers`, `releaseState`, `isAdult`   |
| Shikimori | `kind` and `airedOn`                                                                                          | The franchise members and the first series year |
| Shikimori | The `prequel` links of `related`, found by the `shikimori` reference. A link outside the catalog gives no ID. | `prequelIds`                                    |

### Vote counts

- Store the TMDB vote count and the TV state from each detail read. For the stored titles, read the vote counts one time through discover. Then do one detail pass of all queue titles, films and TV series, about 13,000 requests. It fills the collection key, the production countries, the TV state and the vote count before the first queue build.
- The TMDB vote pass and the detail pass use the TMDB rate limit and the job rules of [Import jobs](catalog-spec.md#import-jobs). A failure of one record fails only that record.
- The detail pass reads the details of the queue titles that the queue build selects with the vote counts of the vote pass, within the queue caps. After the pass, the TMDB [partial updates](integration-tmdb-spec.md#partial-updates) and the [age rule](integration-tmdb-spec.md#storage-age) keep the fields current.
- Order: the TMDB vote pass, then the detail pass, then the first queue build. Until the detail pass succeeds, a queue build builds the anime queue only.
- Add `votes` to the fields of the Kinopoisk poster lookup. This needs no more requests for the titles that the poster worker reads.
- For titles that already have a Kinopoisk poster, do one vote pass in the order of the TMDB vote count. It uses the same request, with at most 250 TMDB IDs. It has a reserved part of the poster share: 10% of the poster share each day, at least 1 request when the poster share is above 0. A vote read sends no `notNullFields` filter. The poster worker uses the other 90%. The vote pass does not wait for the poster worker.
- A Kinopoisk vote pass result changes only `kinopoiskVotes`. It does not change the poster or the anime mark.
- Read the vote count of each matching non-anime result, also when the result has no Kinopoisk poster. The poster host rule applies only to poster links. Set the read time for each title that the pass asks for, also when Kinopoisk gives no result or no vote count. A title without a read time comes before a title with a read time.
- The first 25,000 titles need 100 requests, about 10 days of the reserved part of the default poster share. Until then, the ranking uses the TMDB vote count multiplied by the category factor for titles without a Kinopoisk count. A Kinopoisk count of 0 is the same as no count.
- Read the Kinopoisk votes of a queue title again after 90 days.

### Shikimori job

- Shikimori becomes a source of viewer counts, franchise keys and release states. It does not become a search, genre or metadata provider.
- Read the [public GraphQL API](integration-shikimori-spec.md#public-graphql-api) for the catalog items with a `shikimori` reference. Send the reference IDs. Never match by title.
- A full read is about 600 requests. Use the [limiter share](integration-shikimori-spec.md#scheduling-limits-and-failures) of the job. List synchronization has priority.
- Run the job each Monday at 03:00 UTC. It is a durable job with a cursor, pauses and a lock.
- Use no user token. The job never changes list sync connections, mappings or tokens.
- On HTTP 403, stop the job and keep the cursor. An operator starts the job again. On HTTP 429, obey `Retry-After` and pause the job.
- A missing field or a missing record keeps the stored value.
- When the Shikimori start date has only a year, use the year.

### Titles before 1980

The TMDB import starts at 1980. Add the well-known older titles one time. These titles do not count for the import limits.

| Kind      | Condition                                                       | Expected number |
| --------- | --------------------------------------------------------------- | --------------- |
| Films     | At least 100 TMDB votes, or original language `ru` and 20 votes | About 3,400     |
| TV series | At least 50 TMDB votes, or original language `ru` and 5 votes   | About 270       |

- Select the titles through TMDB discover with `primary_release_date.lte` (film) or `first_air_date.lte` (TV) set to `1979-12-31`, and `vote_count.gte`. For the `ru` condition, add `with_original_language=ru` and the lower vote count.
- Keep `include_adult=false` and `without_keywords=210024`. The [anime rule](integration-tmdb-spec.md#anime-rule) and the non-adult rule stay.
- These titles do not count for `TMDB_IMPORT_MAX_MOVIES`, `TMDB_IMPORT_MAX_TV` or the daily growth. See [Partial import](integration-tmdb-spec.md#partial-import).
- After the import, the usual updates and the age rule apply.

### Queue build and routes

- A daily job builds the base queue of each category and stores the rank of each tile. It starts each day at `CATALOG_SCHEDULE_TIME_UTC` when the last build is complete. It also starts after each succeeded Shikimori job, because that job changes the viewer counts and the franchises. It starts after each succeeded TMDB detail pass, because the first build with films and TV series needs that pass. When a build runs at that time, another build starts after it. A failed build keeps the last queue and deletes its own partial rows. A successful build becomes the current queue, then deletes the rows of all other builds in the same transaction. The base queue has no private data.
- The [admin controls](#admin) start the one-time passes and show the state of all quick marking jobs.
- The backend prepares the items of each session. The device does not rank or filter items. It removes only the items that the local library already has, for example after a library change during a paused session.
- `POST /api/v1/library/mark-sessions` needs a signed-in session. It takes the category, the period, the genre and the country of production. It returns up to 40 items in the final order: the item keys, the catalog IDs, the eligible member IDs of each franchise, the release states and the release years.
- To prepare the items, the server applies the filters and the eligibility rules, removes the owner's library entries, private decisions and handled franchises, applies the [adaptive ordering](#adaptive-ordering-in-the-first-release) and starts at the owner's queue position. It orders at most 80 eligible items from the position, then takes 40. It wraps once before it reports the queue exhausted. Two parallel requests of the same owner and filters never get the same items: the server locks the queue position during the request, and reads the queue of one build only.
- `POST /api/v1/catalog/items/batch` needs a signed-in session. It returns the snapshots and the release states of at most 50 catalog IDs, in the request order. An unknown ID gives no result. The response has no private data and no vote or viewer counts. Use additional requests for large groups.
- The library routes follow the [feature route rules](library-api.md#feature-routes-and-owner-data): the owner from the credential and the `X-Filecab-Owner` precondition. A guest has no access. Only the website session has access to the decision and session routes. An extension token gets no access. There is no guest data on the server.
- The server stores the queue position of the owner for each filter combination. A session request advances it. The server does not store the frozen session, its order or its Undo records.
- `GET /api/v1/library/incomplete-franchises` needs a signed-in session. It returns the owner's handled anime franchises and film collections that have at least one released member missing: the franchise key, the member IDs and the entry IDs. The library filter Incomplete franchises uses it. The device keeps the last result for offline use.
- Keep private data out of public catalog responses.
- Use ordinary library writes and [local replication](local-storage.md) for library results. Preserve the real added date and existing library ordering.

### Private outcomes and local state

| Concern        | Rule                                                                                                                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Durable result | One current decision per owner, subject kind (title or franchise) and stable subject ID. Store skipped or unsure and modification time. Library statuses, scores and progress stay in library entries. Derive handled groups from membership.                                                                                                                |
| Proposed API   | GET /api/v1/library/mark-decisions lists current private decisions. POST to the same route upserts or clears up to 500 keys idempotently. The server sets the decision time when it accepts the write. It ignores the device time. A cleared decision stays as a tombstone. Tombstones do not count toward the 20,000 limit. Use a separate RxDB collection. |
| Scope          | Keep group and member keys independent. Enforce disjoint library and conflicting private outcomes in one transaction. Reject stale offline skips for existing entries.                                                                                                                                                                                       |
| Sync           | Sync on open, changes and reconnect. Last accepted private update wins. Deduplicate retries. Refresh stale local results before destructive changes.                                                                                                                                                                                                         |
| Undo           | Keep previous values and expected revisions only in local unfinished session state. Write inverse operations through normal replication. Clear temporary state on completion. Keep unsent writes until acknowledged.                                                                                                                                         |
| Deletion       | Removing an entry restores eligibility in queue order. Sign-out clears local account data. Account deletion erases private outcomes.                                                                                                                                                                                                                         |
| Limits         | Retain the proposed 20,000 private decisions per owner. Never silently discard decisions at the limit. Private lists remain outside backups by assumption.                                                                                                                                                                                                   |
| Privacy        | No public API, public counts, extension reads or writes, archived batches or completed-session event logs.                                                                                                                                                                                                                                                   |

Server rules for private decisions:

- A decision is [feature owner data](library-api.md#feature-routes-and-owner-data). It is not in the public library, the replication change feed, the backup or the extension.
- A write over the 20,000 limit fails with a clear error. It never removes other decisions.
- Disjoint rule: a library write that creates an active entry clears a conflicting decision of that title and its franchise, in the same owner transaction. This includes a backup restore. A decision write that conflicts with an active entry fails.
- A retried write with the same key and modification time is a no-op.
- An entry delete keeps the decisions. The title becomes eligible again in queue order.

Local collections, website only, in the bound library database. They are [feature collections](local-storage.md#feature-collections).

| Collection      | Schema version | Content                                            | Synchronization                                                  |
| --------------- | -------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| `markDecisions` | 1              | The private decisions                              | The decision routes, on open, after each change and on reconnect |
| `markSessions`  | 0              | One unfinished session for each filter combination | None. Device only.                                               |

- The device keeps the last result of `GET /api/v1/library/incomplete-franchises` for offline use.
- Library results use the ordinary `entries` collection and its replication.
- A retry of a decision write sends the same key and modification time, so the server finds the duplicate.
- Undo of a write that is not sent removes it locally. Undo of a sent write sends a compensating write. A newer edit from another device stays.
- A finished session discards its order, processed keys and Undo records. The decisions and the library entries stay.

### Lifecycle

| Event                                 | Quick marking data                                                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guest                                 | No local or server data. [Website first sign-in](local-storage.md#website-first-sign-in) adopts nothing.                                                  |
| Session lock                          | The local collections stay with the locked library.                                                                                                       |
| Website sign-out or an account switch | [Website sign-out](local-storage.md#website-sign-out) deletes the database with both collections and the stored titles. No later write stores them again. |
| Delete all data and account deletion  | The [account deletion](auth.md#account-deletion) cascade removes the decisions and the queue positions. The website deletes the local database.           |
| Backup and restore                    | Decisions are not in the backup. A restore runs the disjoint rule.                                                                                        |
| Extension                             | No quick marking data                                                                                                                                     |

### Admin

The quick marking jobs are [feature jobs](admin-panel.md#feature-jobs) in the Quick marking section of the admin panel. The feature name is `quick-marking`, so the routes are `GET catalog/admin/quick-marking?job=`, `POST catalog/admin/quick-marking` and `POST catalog/admin/quick-marking/stop`.

| `job`              | Job                                                | Start                                                                                                                                                      |
| ------------------ | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shikimori`        | [Shikimori job](#shikimori-job)                    | Each Monday at 03:00 UTC, when the last run is complete, or operator                                                                                       |
| `queue-build`      | [Queue build](#queue-build-and-routes)             | Each day at `CATALOG_SCHEDULE_TIME_UTC`, after each succeeded `shikimori` or `tmdb-details` job, or operator                                               |
| `tmdb-votes`       | TMDB vote pass of [Vote counts](#vote-counts)      | Operator, one time                                                                                                                                         |
| `tmdb-details`     | TMDB detail pass of [Vote counts](#vote-counts)    | Operator, one time, after `tmdb-votes` and before the first queue build                                                                                    |
| `tmdb-before-1980` | [Titles before 1980](#titles-before-1980)          | Operator, one time                                                                                                                                         |
| `kinopoisk-votes`  | Kinopoisk vote pass of [Vote counts](#vote-counts) | Each day at `CATALOG_SCHEDULE_TIME_UTC`, when the last run is complete, or operator. A run reads titles without votes and queue titles older than 90 days. |

- The `kinopoisk-votes` card counts its requests in the current Kinopoisk day. The [Posters](admin-panel.md#posters) budget values include them.
- The jobs keep their own job table, as Feature jobs permits.
- A wait for the Kinopoisk day budget or for the poster worker is not a provider pause. It does not count toward the pause limit.

### Release order

1. Null progress support. Done: it is in `master`, and the extension with this support is released.
2. Update the linked specifications and catalog data jobs.
3. Build the base queues, genre and country filtering, sequel metadata, and the server session preparation with adaptive ordering. Review the first 100 results per category and decade.
4. Implement private decisions, group handling, library filters, frozen sessions and reversible operations.
5. Validate mockups, then build Grid, panels, Cards and standalone rating.
6. Populate production data and run the checks below before showing navigation. Existing provider licensing gaps remain tracked in [Roadmap](roadmap.md#known-gaps).

## Mockups

### Visual base

- Use the current look: [mobile library](screens/mobile-library-cards.png), [mobile filters](screens/mobile-filters.png), [desktop library](screens/library-cards.png) and [dark layout](screens/dark.png).
- Use the colors in [styles.scss](../packages/ui/src/styles.scss) and the status colors in [status-colors.scss](../packages/library/src/styles/status-colors.scss).
- Use the supplied [icons](../apps/extension/public/icons). Use plain color blocks for posters, as the current mockups do.
- Mobile frame: 390 × 844 CSS px. Desktop frame: 1440 × 900 CSS px.
- Use the light theme and English texts, unless the table gives other values.

### Frames

| ID     | Screen and state                                                                   | Layout |
| ------ | ---------------------------------------------------------------------------------- | ------ |
| M01–02 | Empty and populated library with navigation and rating entry                       | Both   |
| M03    | Default four-poster Grid with full lower row visible                               | Mobile |
| M04–05 | Two selected, one unsure, one unanswered. Show skip count and dark Russian variant | Both   |
| M06    | Next batch after skip, persistent Undo                                             | Both   |
| M07    | Long title, missing artwork, Watching, retry, compact filters                      | Mobile |
| M08    | Title panel with status menu and no forced progress input                          | Both   |
| M09–10 | Anime group before selection and Naruto panel after two selections                 | Both   |
| M11    | Full-width Cards feed with description, hint and decided row                       | Mobile |
| M12    | Both directions below and above threshold, including reversal                      | Mobile |
| M13    | Group row and Choose titles                                                        | Mobile |
| M14    | Both private lists, restore and empty state                                        | Both   |
| M15–16 | Loading, offline, failure and exhausted queue                                      | Both   |
| M17    | End of feed with unresolved items and bulk skip                                    | Mobile |
| M19    | Inline Rate picker and dismissal after mark                                        | Mobile |
| M20    | Library rating run, Back, Skip and completion                                      | Both   |
| M21    | Incomplete franchises and unknown progress filters                                 | Both   |
| M22    | Genre, production country, decade and year at 200% zoom                            | Both   |

### Final mockups

The final mockups are in [screens/quick-marking](screens/quick-marking/). The file name starts with the frame ID. The repository keeps one mockup for each layout. Desktop mockups exist only where the desktop layout differs from the mobile layout. M05 is the dark Russian variant of M04: use the theme tokens. The loading, load failure, empty list, rating completion and closed picker states use shared patterns and have no file.

| ID  | Mobile                                                                                                           | Desktop                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| M01 | [Empty library, Mark tab](screens/quick-marking/m01-empty-library-mark-tab-mobile.png)                           | —                                                                                                   |
| M03 | [Four-poster Grid](screens/quick-marking/m03-default-four-poster-grid-mobile.png)                                | —                                                                                                   |
| M04 | [Decisions and skip count](screens/quick-marking/m04-two-seen-one-unsure-one-unanswered-mobile.png)              | [Grid with complete rows](screens/quick-marking/m04-grid-with-decisions-and-skip-count-desktop.png) |
| M06 | [Next batch, Undo](screens/quick-marking/m06-next-batch-after-skip-persistent-undo-mobile.png)                   | —                                                                                                   |
| M07 | [Long title, Watching, retry](screens/quick-marking/m07-long-title-no-artwork-watching-retry-mobile.png)         | —                                                                                                   |
| M08 | [Title panel](screens/quick-marking/m08-title-panel-with-decision-menu-mobile.png)                               | [Title panel dialog](screens/quick-marking/m08-title-panel-dialog-desktop.png)                      |
| M09 | [Anime group](screens/quick-marking/m09-anime-group-before-selection-mobile.png)                                 | —                                                                                                   |
| M10 | [Naruto panel](screens/quick-marking/m10-naruto-panel-after-two-selections-mobile.png)                           | [Naruto dialog](screens/quick-marking/m10-naruto-dialog-after-two-selections-desktop.png)           |
| M11 | [Cards feed](screens/quick-marking/m11-cards-feed-with-description-hint-and-decided-row-mobile.png)              | —                                                                                                   |
| M12 | [Swipe states](screens/quick-marking/m12-swipe-states-both-directions-and-reversal-mobile.png)                   | —                                                                                                   |
| M13 | [Group row](screens/quick-marking/m13-group-row-and-choose-titles-mobile.png)                                    | —                                                                                                   |
| M14 | [Skipped, Restore](screens/quick-marking/m14a-skipped-list-with-restore-mobile.png)                              | —                                                                                                   |
| M15 | [Offline next page](screens/quick-marking/m15b-offline-next-page-mobile.png)                                     | —                                                                                                   |
| M16 | [End of the period](screens/quick-marking/m16b-exhausted-queue-end-of-the-period-mobile.png)                     | —                                                                                                   |
| M17 | [End of feed, bulk skip](screens/quick-marking/m17-end-of-feed-with-unanswered-items-and-bulk-skip-mobile.png)   | —                                                                                                   |
| M19 | [Rate picker after Seen](screens/quick-marking/m19a-rate-after-seen-picker-open-mobile.png)                      | —                                                                                                   |
| M20 | [Rating run](screens/quick-marking/m20a-library-rating-run-mobile.png)                                           | —                                                                                                   |
| M21 | [Library filters](screens/quick-marking/m21-library-filters-incomplete-franchises-unknown-progress-mobile.png)   | —                                                                                                   |
| M22 | [Filters at 200% zoom](screens/quick-marking/m22-quick-marking-filters-at-200-zoom-top-of-the-scroll-mobile.png) | —                                                                                                   |

The spec text wins when a mockup differs from it.

Prioritize M03, M04, M10–12, M17, M19 and M20. Validate poster recognition with real artwork in usability tests. Test release thresholds, accidental skips and whether users discover secondary actions without guidance.

### Sample data

| Category  | Titles                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Films     | The Matrix · Матрица (1999), Fight Club · Бойцовский клуб (1999), The Green Mile · Зелёная миля (1999), The Sixth Sense · Шестое чувство (1999), The Mummy · Мумия (1999), American Beauty · Красота по-американски (1999), Notting Hill · Ноттинг Хилл (1999), Toy Story 2 · История игрушек 2 (1999), Sleepy Hollow · Сонная Лощина (1999), American Pie · Американский пирог (1999), Home Alone · Один дома (1990), Brother · Брат (1997) |
| TV series | House · Доктор Хаус (2004), Lost · Остаться в живых (2004), Prison Break · Побег (2005), Supernatural · Сверхъестественное (2005), Scrubs · Клиника (2001), Interns · Интерны (2010)                                                                                                                                                                                                                                                         |
| Anime     | Attack on Titan · Атака титанов (2013), Death Note · Тетрадь смерти (2006), Fullmetal Alchemist: Brotherhood · Стальной алхимик: Братство (2009), Your Name · Твоё имя (2016), Steins;Gate · Врата Штейна (2011)                                                                                                                                                                                                                             |

Description of The Matrix for the title panel:

- English: "A programmer learns that his world is a computer simulation. He joins the people who fight against the machines that control it."
- Russian: «Программист узнаёт, что его мир — компьютерная симуляция. Он присоединяется к людям, которые борются с управляющими ею машинами».

The Naruto panel has 27 titles: 4 series, 13 films and 10 OVAs and specials. Use these rows:

| Group             | Rows                                                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Series            | Naruto (2002), Naruto: Shippuden (2007), Rock Lee's Springtime of Youth (2012), Boruto: Naruto Next Generations (2017)       |
| Films             | Naruto the Movie: Ninja Clash in the Land of Snow (2004), The Last: Naruto the Movie (2014), Boruto: Naruto the Movie (2015) |
| OVAs and specials | Naruto: The Cross Roads (2009), Naruto x UT (2011)                                                                           |

## Changes to other specs

This document owns all other quick marking rules. Shared specs change only for a shared rule or for a row of an allowed shared table. See [Specification format](contributing.md#specification-format).

| Spec                                                                                    | Change                                                                            |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [NAV-02 and NAV-07](functionality.md#2-surfaces-and-navigation)                         | Add the `/mark/{category}` routes, the website item Mark watched and the Mark tab |
| [Shikimori limiter](integration-shikimori-spec.md#scheduling-limits-and-failures)       | Add the share row of the Shikimori job                                            |
| [Kinopoisk day budget](integration-kinopoisk-spec.md#poster-lookup)                     | Add the vote pass share row                                                       |
| [Specifications](index.md), [Scope](functionality.md#1-scope) and [Roadmap](roadmap.md) | Add a link to this document                                                       |

## Verification

- Start with 40 films. At standard mobile size see ten pages of four, with all four visible at once. Repeat with 7 titles and verify 4 + 3. At 200% zoom reach every control.
- Exclude Planned and every other library status from both fresh views. Exclude skipped and unsure titles. Restore an unsure item and check eligibility. A deleted entry may appear after queue wrap.
- Mark two of four and defer one. Next skips exactly one. Mark another, then undo twice after more than ten seconds. The previous page returns with two marks and one deferred item intact.
- Scroll through Cards, change filters and reload. No implicit skip. Switch views after nonconsecutive answers. Verify first unanswered ID, fixed order across daily rebuild and no duplicates.
- Test short, full, reversed, diagonal and cancelled swipes. Verify menu equivalence, reduced motion and stable row placement. Close Rate without a score and check Seen. Undo a scored mark in one step.
- With 18 Seen, 5 Planned, 12 Not seen and 3 unsure out of 40, offer to skip exactly 2. Review both. Skip them and select Next. Verify that the next session opens with other titles and that no order or undo log of the finished session remains. Current outcomes survive.
- In rating mode, Back changes a score. Skip leaves an item unrated. A failed save offers Retry.
- Open Naruto and close unchanged. Select only Naruto and Shippuden. Verify two entries, no scores, one handled group and an incomplete franchise in the library. No group in the next session. Check group skip and member restore independently.
- Both bulk series commands exclude announced works, films, specials and series that already have an entry or a decision. Undo Not seen any series and verify that it restores all affected members. Verify first series year even when another poster is used. Test a group without series.
- Mark an ongoing series, a series of unknown state and a finished one. Verify null, null and full progress respectively, no prompt and filter behavior distinct from zero.
- Check filter intersections, default popularity for cold starts, sequel priority, decade adaptation and retained popular results. Rebuild failure keeps the previous queue. Exclude adult, promo, music and unreleased titles.
- Open an offline cached description. Mark and undo offline, reconnect and compare devices. Verify newer external edits survive Undo. Test failed writes, sign-out, account deletion and public privacy. As a guest, open the route and see the sign-in state with no queue request.
- Server: a guest request, another owner, the 500-key and 20,000-decision limits, an idempotent retry, a stale skip, the disjoint rule in one transaction, the queue position of each filter combination and the wrap. No public route returns a decision. Account deletion removes the decisions and the queue positions.
- Device: an offline decision and its Undo, a retry after reconnect, two devices, sign-out cleanup and no decisions in a guest library.
- Providers, with recorded fixtures: the TMDB vote count from a detail and a discover row, the TV states `Returning Series`, `Ended` and `Planned`, a film with and without `belongs_to_collection`, the production countries. The Kinopoisk lookup stores `votes.kp`, and a missing value keeps the stored value. The vote pass stays in its share. The Shikimori field values, a censored title, the stop on 403, the pause on 429, the list sync priority and a restart from the cursor. The titles before 1980 keep the import limits unchanged.
