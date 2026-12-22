# Library and catalog UI

## Purpose

This document defines the shared library and catalog screens on the website and the
extension full page, Settings and the popup. [Functionality](functionality.md) owns the product requirement IDs.
[Catalog](catalog-spec.md) owns the server contract.

## Full-page layout

The [dark mockup](screens/dark.png) defines the layout. The [light mockup](screens/light.png)
defines colors only. Use the supplied [Filecab logo](../apps/extension/public/wish-list-icon.png)
and [SVG icons](../apps/extension/public/icons). Keep their data. Do not redraw them.

| Area         | Required behavior                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Full page    | Fixed sidebar, flat navigation, a separator line before Settings, language control at the bottom, clear library header. [NAV-07](functionality.md#2-surfaces-and-navigation) owns the navigation items.            |
| Results      | Poster cards with status, year, progress and rating. Search and filter toolbar, status tabs, grid and list switch, pagination.                                                                                     |
| Scrolling    | The page fits the viewport and only results scroll. Category and filter controls stay above. Count, Per page, Sort by, Order and pagination stay below, in one row at a width of 1180 CSS px or more. No overlays. |
| Cards        | At a window of 1192 × 554 CSS px, three columns show two complete rows with metadata, as in the [public library mockup](screens/public-library.png). Titles keep two lines. Badges leave space for the menu.       |
| Data         | Show actual saved data. Never show bundled mockup samples, except in the home page popup preview. A poster failure keeps the actions.                                                                              |
| Availability | Keep edit, delete, Undo and recovery available in the extension and on the website. Both read the owner library from the local database and show empty and unavailable states separately.                          |

## Settings

Follow the [Settings mockup](screens/settings.png): Account, Sync and Appearance cards on
the full page, compact sections in the popup. Account and sign-in controls appear only
in Settings. Keep logout, session controls and diagnostics available. Keep drafts while the owner stays the same. Follow [Website sign-out](local-storage.md#website-sign-out) when the owner changes.

| Section      | Required behavior                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account      | Show real account state only. Do not invent name, email or avatar fields.                                                                                                                                                    |
| Sync         | Enable Sync now for the active account after its device library is available. Show the status during linking, download and recovery. Show the last success only after an observed replication, with localized date and time. |
| Website sync | Show the local replication status. In memory storage, show the warning about data loss on reload or tab closure.                                                                                                             |
| Appearance   | Accessible Light and Dark segmented buttons and explicit language selection.                                                                                                                                                 |
| Icons        | Use the supplied navigation, theme, sync, rating and pagination SVGs. Shared copies keep the original data.                                                                                                                  |

## Popup routes

- Offer Page, Search and Settings only. Show compact branding, header actions and Page and Search tabs.
- In Settings, replace the tabs with Back, the Settings title and the logo.
- Default, invalid and legacy routes, including Library, go to Page.
- Settings Back always goes to Page, not to the previous route.
- Back has the 34 px logo height, 12 px horizontal padding and a pointer cursor.
- The external-link action opens `full-page.html` in a new tab.
- Do not show library browsing or a Library tab in the popup.
- Popup navigation does not change full-page category and mode preferences.
- Background sync can stay mounted without a browsing interface.

## Catalog search

- Read provider capabilities before a search.
- Permit a blank query only when the provider sets `browse` to true.
- Show only the filters and orders of the selected operation.
- Wait 500 ms after a query change.
- The search fields of the library, the catalog and the public libraries keep the typed text, the caret and the focus while the results load.
- A search field with text shows a Clear button. Clear empties the field and keeps the focus in it. In the mobile layout, the button is 36 px and has a gap after the last character.
- Cancel the previous request when any search input changes. Ignore its result.
- Reset the page when category, locale, provider, query, filter or order changes.
- Use `hasMore` for Next. Show Last only with an exact total.
- Keep website search options in the route query. Do not put private notes or page URLs in it.
- Use the deployment default provider. Do not show provider, release season, MyAnimeList ID or provider rating controls.
- Do not send removed filter values from saved route parameters.
- Show Release year and Format as compact library-style filters with placeholders, not labels. Use the shared select for Format.
- Show manual entry creation only in library mode.
- The rules of this section apply to full-page and website catalog search. [Popup search](#popup-search) has its own interface.

## Popup layout

Use the [popup mockup](screens/popup.png).

- The header shows the brand, a Page and Search switch, the full-page link and Settings.
- Page and Search show category tabs with Anime, Films and TV, then one title field, then popup cards.
- A popup card shows the poster, the title, the year and, for a saved entry, a status menu, the personal rating, episode progress with − and + buttons and a progress bar.
- A status choice, a rating, −, + and a click on the progress bar save at once with the current entry version. A typed progress value saves on Enter or when the field loses focus. A negative or noninteger value is rejected and the saved value returns. A failed save shows an error on the card.
- A card for an unsaved catalog result has no personal controls. Its Add title button opens the editor.
- A popup card, saved or unsaved, has a Details button at the bottom right of the poster. It uses the same mechanic as the library cards: the details replace the card body, the poster and the Details button stay visible, and the button or Escape closes them. See [Genres and details](#genres-and-details). A popup card has no genre icons.
- The title and the poster open the editor. On the Page tab, they link the page to a saved entry that does not hold the page URL. The save removes the link from the entry that held it. See [EDIT-04](functionality.md#5-catalog-search-editing-and-saving). A search-only page has no link, so its cards open the editor.
- On the Page tab, a link mark shows the entry that holds the page URL. The mark has no action.
- Page and Search share the title text and the category. The route keeps them in the path and in the `q` parameter. The Page tab fills the title from the page only when the text is empty.
- The Page tab always searches the catalog by the title text. The entry that holds the page URL comes first, then matching library entries, then catalog results. Each title appears once. The empty result message is hidden when a card is shown.
- Add manual entry is at the bottom of the Page tab.
- While the Page tab reads the page, and while a search runs, show two skeleton popup cards. Hide the skeleton shapes from assistive technology. Announce "Reading the page…" or "Searching…". Do not show a loading text.

### Popup theme

The popup uses the theme of the active page. The full page and the website use the theme setting.

- When the popup opens, read the background of the active tab. Read only a tab that the Page tab can read, see [PAGE-01](functionality.md#4-page-extraction-and-matching). The read gets only colors, not page text.
- Find the background at six points near the left and right edges of the viewport, at 25 %, 50 % and 75 % of its height. At each point, go from the top element up to the first element with a background that is at least half opaque. The edges usually show the page background and not a video player or a poster.
- A point is dark when the relative luminance of its background is less than 0.5. The page is dark when most points are dark. With an equal count, or with no background found, use the `color-scheme` of the page: dark only when it permits dark and not light. Otherwise the page is light.
- Show the popup after the read, or after 300 ms. If the read fails or takes longer, use the theme setting.
- The popup Settings do not show the theme choice. The popup does not change the theme setting.

## Status control

Every card control that edits a status uses one status dropdown: the popup cards and the library and catalog cards on the full page and the website. The editor uses status chips, as specified in Entry editor layout.

- It shows the status as a colored label. The list opens below or above the control and stays inside the window.
- Its width fits the current label and the arrow. An open list does not change the width.
- Every status label and dropdown has one size: a pill 24 px high with 13 px semibold text. This applies to cards, list rows, the popup, the public library and the mobile cards.
- An open list does not lock the page scroll.
- On a card, a status choice saves at once with the current entry version. In the editor, it changes the draft.
- A full-page card shows the dropdown on the poster. A list row shows it in the status column.
- The full-page cards offer No status, which clears the status. Library filters are not status edits and keep their own select.

## Progress control

The popup cards, the library and catalog cards and the editor use one progress control.

- It shows −, a number field, the episode total and +, then a progress bar. In the editor, put the episode total after + and the progress bar below them.
- A click on the bar sets the progress to the episode at the click position, rounded to a whole episode. A drag on the bar shows the episode under the pointer in the bar and the number field, and sets it on release. A drag that leaves the bar continues. Without a known total, the bar has no action.
- The bar has a larger invisible hit area above and below it. The last 16 CSS px of the bar and a 12 CSS px area after its end select the total. On a bar narrower than 64 CSS px, the last quarter of the bar selects the total.
- On a card, a drag saves only the released value.
- During a drag, show "Episode N of M" above the bar at the pointer. On a mobile card, after the save, show "· saved" after it for a short time.
- The number field accepts digits only. A blank or invalid value returns the current value.
- On a card, each change saves at once with the current entry version. In the editor, each change updates the draft, and Save persists it.
- A list row shows only the number field and the total.

## Popup search

The popup Search tab uses the same catalog search contract, debounce and cancellation as the full page.

- Do not show other filters, provider controls or ordering.
- Show popup cards. Do not use the full-page grid or list layout.
- Show Previous and Next. Enable Next only when `hasMore` is true.
- Show loading, empty, offline and error states separately.
- Add title on a result opens the popup editor. See [SEARCH-03](functionality.md#5-catalog-search-editing-and-saving).
- A search save has no viewing link.

## Matching results to the library

- Keep the complete owner library separate from catalog results.
- Match a result by internal identity or an equal reference.
- Show personal fields only from the matched entry.
- A title match is a suggestion. It needs user confirmation.
- A category conflict or a contradictory identity stops the operation.

## Add and rating

Add title saves the result directly:

- status `planned`, personal rating 0 and progress 0;
- title from the requested locale;
- no editor.

Keep the result in place. After the save, hide Add and show the saved state and a personal
rating control. Prevent duplicate submissions. A failed write shows an error and permits a retry.
Edit opens the saved entry. Manual creation does not need a provider response.

## Entry editor layout

Use the [entry editor mockup](screens/entry-editor.png). Add and Edit use the same layout in the popup, the full page and the website.

- Set the dialog width to 460 px. Keep at least 16 px on each side of the dialog.
- Keep at least 16 px above and below the dialog. Scroll the fields when they do not fit. Keep the heading and action buttons visible.
- If the window height is 220 px or less, scroll the full dialog.
- In the extension popup, the editor fills the popup. The popup page behind it does not scroll.
- Put a Close button with the close icon at the top right of the header. It closes the editor without a save, as Cancel does.
- Put the poster at the top left. Without a poster, show a placeholder with the Poster label.
- Put the title next to the poster. An entry without a catalog link has a Title field. The title wraps to more lines. Enter in the title saves. An entry or a draft with a catalog link has no Title field. It shows the catalog title in the interface language as read-only text, and the text changes with the language.
- Show a tooltip when the pointer is over the read-only title or when the title has keyboard focus. Show each available catalog title on a separate line with its language code. If no catalog titles are available, do not show a tooltip.
- Below the title, show the host of the viewing link as a link after "from", the category and the year. Hide a missing part. Do not show a Category field.
- Below that line, at the bottom of the poster height, put the progress control without a label. The progress bar spans the column. A missing episode total shows its hint below the bar.
- Below the poster, put Status, Rating, the comment and the description, in this order.
- Show each status as a chip with a colored dot, including No status, which clears the status. The pressed chip is the draft status.
- The mobile editor keeps the Progress section between Rating and the comment. See Mobile layout.
- Show the Rating label with the draft score or Unrated, and one button for each score from 1 to 10 in one row. A click selects a score. A click on the selected score clears the rating.
- Without a comment, show Add comment. A click shows the comment field and moves the focus to it. A saved comment shows the field at once.
- Below the comment, show the catalog description as read-only text with the Description label. Use the description in the interface language, or else the other language. If there is no description, do not show the section. Show it in all modes: Add and Edit, the popup, the full page, the website and the mobile layout.
- Put the viewing link next to its label.
- Put the Enter and Esc key hints at the bottom left. Put Cancel and Save at the bottom right. Use the primary button style for Save.

## Association and merge

- Catalog association uses the entry version. It keeps the entry UUID, added date and user fields.
- If a second entry has the catalog identity, show both entries and the chosen user fields before the merge.
- The manual entry survives. It keeps the link of the entry with the latest modified time. If that entry has no link, it keeps the link of the other entry. The preview shows the kept link.
- An association without a merge applies at Save. It still checks the entry version, and a stale version shows a conflict.
- A merge shows the preview. The owner confirms it before apply. Check both versions again before apply.
- Both clients check the local revisions and save the association or merge locally. Record a merge in the local journal. Complete journal recovery before reads, writes or replication.
- If a newer row conflicts with recovery, stop. Keep the journal for raw recovery export.
- A failed preview or a stale version keeps the draft. It does not release a source claim.

## Toolbar and views

- Library and catalog use one configurable filter toolbar.
- Follow the [light mockup](screens/light.png) for the search field and filters.
- The library toolbar has the search field and a Filters button. It has no Add button: the owner adds titles from the catalog, the popup or an import. The Filters button shows the number of active filter groups. It opens the filter panel. See [Library filters](#library-filters).
- Put one view switch at the right end of the category bar. It applies to the active page.
- On the Library screen and on a public library, each category tab shows the number of titles in that category, as the default filters count them: hidden titles do not count. Show no number while the library loads. The Catalog tabs and the mobile category segments have no numbers.
- Offer card and list views. Keep the selected view when the query or page changes.
- Use one result collection component and one result component for both views.

## Library filters

Use the [filter sheet mockup](screens/mobile-filters.png). The full page and the mobile layout use the same panel. On the full page, it is a dialog. In the mobile layout, it is a sheet at the bottom of the screen.

- Status: one chip for each status, with its colored dot. A tap includes a status, a second tap excludes it, a third tap clears it, as for genres. Several statuses can be included or excluded. Below the chips, tell that hidden titles stay out unless Hidden is included.
- Rating: From and To selects with the scores 1 to 10.
- Year: From and To number fields.
- Genres: one chip for each genre of the category. A tap includes a genre, a second tap excludes it, a third tap clears it. An excluded genre is struck through. Show the first 6 genres and a "+ N more" chip that shows the others.
- Sort by: one chip for each sort field, then a segmented control for the order.
- The panel edits a draft. Show N titles applies it and shows the number of matches of the draft. Reset clears the draft filters and keeps the sort.
- Escape and a tap outside the panel close it without a change.
- The catalog uses the same panel and the same Filters button. It shows one section for each provider filter: chips for a filter with options, where a second tap clears the chip, and a text field for the year. Sort by shows Default and the provider fields, and the order shows only the directions that the provider supports. Reset clears the filters and keeps the order. Show results applies the draft. The full-page catalog also keeps its sort controls next to the page buttons.

## Mobile layout

A window width of 600 CSS px or less uses the mobile layout on the website and the extension full page. Use the mockups: [cards](screens/mobile-library-cards.png), [filters](screens/mobile-filters.png), [editor](screens/mobile-editor.png) and [Settings](screens/mobile-settings.png).

- Replace the sidebar with a bottom tab bar: Library, Catalog and Settings, each with its icon and label. The current tab uses the accent color.
- At the top, show the logo icon without the Filecab name and the category segmented control in one row. In Settings, show the Settings title instead.
- Below, show the search field and the Filters button with the number of active filter groups. The mobile layout has no list view. It shows cards also when the URL selects the list view.
- Below the toolbar, show the number of matches and the included and excluded statuses and genres. Show an excluded value as "not" and its name. At the right, show the sort field and the order arrow. A tap on it opens the filter panel.
- The toolbar and this line stay at the top of the list. A scroll down hides them. A scroll up, the top of the list or focus in them shows them again. Applying filters scrolls the list to the top.
- A card is the shared library card of the desktop grid: the poster at the full card height with the status, the genre icons and the Details button, then the title, the year, the rating and the progress control. Show the title in up to two lines. Do not show the trash button: a swipe deletes. A released progress drag shows the saved episode in the tooltip.
- Load 20 entries, then the next 20 when the end of the list becomes visible. While more entries remain, show two skeleton cards at the end of the list and announce "Loading more titles…". Do not show the pagination panel.
- A swipe to the left on a card shows Edit and Delete. A tap on Edit opens the editor. A tap on Delete deletes with Undo. A tap outside closes the actions.
- The Undo message is at the bottom, above the tab bar. On all surfaces, it shows the title, Undo with the remaining seconds and a Close button. Close removes the message. Undo stays possible until the period ends.
- The editor fills the screen. Its header has the title and a Delete button instead of Close. Delete closes the editor and deletes with Undo. Show the section labels in capital letters, the status chips in three columns and the scores in two rows of five. A status chip has no dot. Its bottom edge has the status color. In the Progress section, put the progress bar after the total in the same row. Always show the comment field, 3 lines high, with the Add a note placeholder. Do not show the Enter and Esc hints. Cancel and Save fill the footer. The popup editor keeps its layout.
- Settings groups its cards under captions: Account & sync, Appearance and Your data. Public library and external lists come after Your data. Appearance has the Light and Dark control and the Language select.
- The catalog uses the same tab bar, header, toolbar, summary line, cards and loading on scroll as the library. The summary shows the total when the provider gives it, the active filter values. It does not show the order. An unsaved result shows Add title instead of the personal controls. A swipe on a saved result shows Edit and Delete.

## Cards

Library entries and catalog results use the same card component. Follow the
[library cards mockup](screens/library-cards.png) for the layout and use the current theme colors.

- Put the poster at the left of the card, at the full card height. Put the title, year, rating and episode controls at the right. Hide an unknown year.
- Show the title in up to three lines. End a longer title with an ellipsis.
- Show the saved status at the top left of the poster.
- Put a trash button at the top right of the card body of each saved card that permits deletion. Show it in the library and catalog. On hover, show it in the danger color with a Delete tooltip below it. Use the same delete and Undo action as the list.
- Open Edit when the user clicks the surface of an editable card or list row. Make the title a button for keyboard access. Keep the other controls independent.
- Put the rating on the year row. Show personal values only for saved entries.
- Films have no episodes. A film card, also in a list row and on mobile, has no episode controls and no progress text. The editor keeps the Progress field.
- Put episode controls at the bottom of the card body: the minus button, the episode field, the total and, at the right end, the plus button. Put the progress bar below them across the card body. A card of a Watched title, also in a list row, in the popup and in a read-only card, does not show the episode controls, the progress bar or the progress text.
- When the owner selects Watched on a card or in the editor and the episode total is known, set the progress to the total.
- Put Add at the bottom of an unsaved catalog card. Open a draft when the user clicks the card surface.
- Start catalog association with Find catalog title in the manual entry editor. Show an association button on each result during association.
- Use the same poster height, text sizes, status badge, rating row and progress track in both modes.

For unsaved results, show an approximate provider rating on a 10-point scale:

1. Convert each positive score with a valid scale to the 10-point scale.
2. Calculate the arithmetic mean.
3. Round to one decimal place and mark the value as approximate.

If no score is available, show Unrated. Never save a provider score as a personal rating.

### Genres and details

- Show genre icons at the bottom of the poster, in at most two rows. Fill the rows from the bottom left corner upward: the first genres fill the bottom row, and the next genres start a row above it at the left. Use the genre icon font. Show an icon only for a genre key that has a glyph.
- Give each icon the localized genre name as its accessible name and tooltip.
- In library mode, a click on a genre applies the genre filter.
- Put a Details button at the right of the poster, above the genre icons. An open Details button uses the accent color.
- Details replace the card body. The poster, the status, the genre icons and the Details button stay visible. The card size does not change.
- The details show the title, the available year and episode count, for example "2024 · 24 episodes", the genre names and the description. Show them in the theme text colors on the card background.
- Scroll the details inside the card body when they are longer than the card. Keep the Details button in place. Close the details with the button or Escape.
- If there is no description, the details show the comment, marked as a personal note. If there is no comment, they show a localized empty text.
- The details also show the viewing link. Open a link in a new tab with `noopener noreferrer`. Show a link only for HTTP and HTTPS.
- List mode does not show genre icons or the Details button.
- Read-only cards, in the public library and in the link dialog, have no Details button. They show the description below the year row, in the free space of the card body, as in the [public library mockup](screens/public-library-cards.png) and the [link dialog mockup](screens/catalog-match-resolve-dialog.png). A longer description scrolls inside that space. The card size does not change. If there is no description, show the comment as a personal note, or else a localized empty text. Progress text or Link stays at the bottom of the body.

### Grid dimensions

Use the [library cards mockup](screens/library-cards.png) as the size reference.

| Item            | Value                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------- |
| Desktop columns | Three, with equal gaps. Two at a window width of 1180 CSS px or less, one at 760 CSS px or less |
| Card            | Column width × 182 CSS px                                                                       |
| Gap             | 12 px                                                                                           |
| Cover           | 136 px wide, full card height; crop the image to fill                                           |
| Genre icons     | 22 px                                                                                           |
| Details button  | 22 px                                                                                           |
| Trash button    | 28 px                                                                                           |
| List thumbnail  | 40 × 40 px                                                                                      |
| Page            | The page size that the owner selects. See [Page size](#page-size)                               |

Library and catalog cards use the same sizes, also for unsaved results with Add.
The link dialog uses the same card. Error text can increase the card height. List mode uses one column.

While the data loads, show skeleton cards with the same geometry, as in the
[loading mockup](screens/library-cards-loading.png). This applies to the catalog, the
public library and the website library. While the website library loads, keep the
search and filter controls, show the skeletons in the selected layout and announce
"Loading your library". Do not show a loading text.

### List rows

Use the [light list mockup](screens/light-list.png). A compact row shows a small poster,
title, year, saved status, episode progress, rating and actions. Align rows with a sticky
column header. Permit horizontal scrolling on small screens. Keep Add and the personal
rating control in list mode. Grid mode does not change.

## Ordering

Library column headers sort the complete filtered library before pagination.

- A header click selects its field and toggles its direction.
- Header, Sort by and Order controls use the same order value.
- An order change resets the page.

In catalog mode:

- Enable a header only for orders that the current provider and operation advertise.
- Show arrows only for supported directions. A header without support has no sort action.
- Send the order to the server. Never sort one result page locally.
- Show Sort by and Order as separate controls.
- Offer the provider default order and supported fields only. Label the default Default in English and По умолчанию in Russian.
- Offer only supported directions for the selected field. When the field changes, keep the direction if it is supported. Otherwise select the first supported direction.

## Personal rating picker

Use the rating popup from the light card mockup for saved cards and list rows.

- Open it from the star and the current score.
- Show Your rating, Clear and scores 1 to 10 in two rows of five buttons.
- Highlight the saved score. Mark the active grid card with an accent outline.
- A selected score saves immediately with the current entry version. Clear saves 0.
- After a successful save, close the popup and return focus to the trigger.
- After a failed save, keep the popup open with an error.
- Escape and an outside click close the popup without a write.

Library mode and saved catalog results use the same picker. Provider scores are display only.
The entry editor shows the scores in a row instead of the picker. A score change updates the draft.
Save the score when the user selects Save in the editor.

## Pagination and loading

Use the library pagination panel style for catalog results. Put Order in this panel.
Do not show an exact page count when the total is unknown.

- Keep the panel visible at the bottom of the result region during first loads and replacement requests.
- Disable navigation and sort controls while loading.
- Do not use old continuation flags for a new request.
- Show skeleton cards or rows that match the selected layout and result dimensions.
- Hide skeleton shapes from assistive technology. Keep the loading status announcement.
- Disable skeleton animation when the user requests reduced motion.
- Remove skeletons on success, failure or offline state.
- Show as many skeleton cards or rows as the page size.

### Page size

The Library and Catalog screens have a "Per page" select in the pagination panel, in the desktop layout.

- Calculate the visible rows from the height of the result region: (region height − 4 + 12) / (182 + 12), at least 1. 182 px is the card height, 12 px is the gap and 4 px is the vertical padding of the grid. A row counts when three quarters of it fits. The last row can then overflow a little, and the region scrolls.
- The options are the column count multiplied by the visible rows, by one more row and by two more rows. For example, with three columns and two visible rows, the options are 6, 9 and 12.
- The default is the first option, so that the first page fills the result region, with at most a small scroll.
- The largest option is 50, the limit of the catalog API. Reduce the rows when an option is larger.
- The list layout uses the same options as the grid.
- Keep a selected size in the `size` URL parameter. Omit the default. Ignore a size that is not an option for the current window, and use the default.
- Show at most seven page buttons: the first page, the last page, the current page and its neighbours. An ellipsis replaces the skipped pages. Near the start, show pages 1 to 5, an ellipsis and the last page. Near the end, show the first page, an ellipsis and the last five pages.
- Recalculate the options when the window changes size. A selection of a page size returns to page one.
- The mobile layout does not show the select. It loads 20 library entries or 12 catalog results at a time.

## Load failure and sign-in states

These states replace the results in the result region. The search and filter controls stay. Pagination and Load more do not show.

| State        | Where                                                                                                                                         | Icon                         | Title           | Text                                    | Action                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | --------------- | --------------------------------------- | --------------------------------- |
| Load failure | The website library, the public library, the extension device library and the catalog, when the data could not be read and no data shows yet. | Warning triangle, red circle | Can’t load data | Something went wrong. Please try again. | Refresh. It reads the data again. |

- Announce a load failure as an alert.
- A visitor without an account binding sees the guest library.
- When the website session expires, hide the bound library and show “Sign in again” with a link to Settings. Other library tabs show this message after manual sign-out or an account switch. Check the session before opening the library again.
- When the user switches accounts on the website, tell them that the switch deletes the previous local library. Offer Switch account and Cancel. Never offer a merge with the previous account.
- Before sign-out or a switch, warn about pending changes, unsaved input and recovery issues. If deletion is blocked, keep the library hidden and show the cleanup status. See [Website sign-out](local-storage.md#website-sign-out).
- A failed refresh of loaded data keeps the data. Settings shows the failure.
- In the catalog, a failed next page on mobile keeps the loaded titles and shows the inline service error.
- Offline, stale, limited and empty catalog results keep their inline messages.
- An unknown public library shows Not found, not the load failure.

## Toast messages

- Show a maximum of three toast messages at one time. Include error messages in this limit.
- When a new message exceeds the limit, remove the oldest message.
- A message closes after 6 seconds. An error message closes after 10 seconds. Each message has a close button.
- Deletions with Undo, delete and Undo failures, and the External lists results (connection result, failed request, busy connection) use the toast stack. Settings does not keep these messages in the page.
- A list job that has not read the remote list yet shows "in progress", not a count of zero.

## Backup settings

Settings shows a Backup section on the website and in the extension.

- Export downloads `backup.json` of the active library.
- Restore opens a file picker. An empty selection does nothing. The client does not limit the file size.
- Both clients validate the file and restore the library on the device. Replication sends the changes later.
- Validation errors show the entry index and field path of up to 20 issues, and the total count. The library does not change.
- The preview dialog shows the counts and conflicts. It offers a download of the current library before replacement, then Restore and Cancel.
- A backup without entries shows a second confirmation before it can clear the library.
- A changed library after the preview shows a conflict message. The owner must preview again.
- In the popup, Restore opens the full-page settings.

## Account deletion settings

Settings shows a Delete account card in the Your data group on the website and in the extension.

- The Delete all data button is enabled only when a user is signed in.
- The button opens a confirmation dialog. The dialog tells the user that the deletion is permanent. It names the account, the server library, the public username, the external list connections and the device library. It offers Cancel and Delete all data.
- Cancel and Escape close the dialog. They change nothing.
- While the request runs, disable the dialog buttons.
- After the deletion, the user is signed out. The card shows that the data is deleted.
- If the server request fails, the dialog stays open and shows an error. The data does not change. The user can try again.
- If the server deletes the account but the client cannot clear the device library, close the dialog and show this result in the card.
- The server rules are in [Account deletion](auth.md#account-deletion).

## Public library settings

Show the Public library section in Settings only after the user signs in.

- The section has one username field and Save. It shows the public address `/u/:username` on the website origin when the username is not empty.
- Before the first save, the section tells the owner that the library shows on the public libraries page and that anyone can see it, except hidden entries, notes and links.
- An empty username turns public access off.
- A username of another account shows a "username taken" message. The field keeps the input.
- If the username request fails, show a Retry action. Show the error code, HTTP status and request ID when available.
- In the extension, show the section for the signed-in account even when device synchronization is paused or the device has no link.
- When a different account signs in, Settings shows the download status until the device library is ready.
- The website routes `/u/:username` and `/u/:username/:category` show the public page. The default category is anime. An unknown or empty username shows Not found.
- The public page uses the full-page layout, as in the [public library mockup](screens/public-library.png). Users is the current navigation item. Library, Catalog and Settings open the visitor's own screens.
- The top bar has a back arrow to `/public-libs`, the public library title, the category tabs, Copy link and the layout switch. Copy link puts the public address on the clipboard and shows a toast.
- The search field says "Search username's library".
- Put the public library title before the category tabs in the top bar. On narrow screens, put the title above the tabs.
- The public page uses the library browser in read-only mode: no Add, Edit, Delete or rating and status controls.
- The public page reads each page of results from the server, as specified in [Public library pages](library-api.md#public-library-pages). It never loads the complete public library.
- A change of the search, a filter, the sort, the page or the page size sends a new request. The search uses the 500 ms debounce of SEARCH-01. While the next page loads, keep the current results and disable the pagination.
- The category tabs show the counts of the response.
- The filter panel shows the count of its draft filters. Use the public count route after 500 ms without a change. Keep the previous count while the request runs. Ignore responses for earlier drafts.
- Keep previous results only for the same public library. Clear them when the username changes or access ends. Ignore responses for an earlier query.
- On mobile, start with page one even if the URL specifies a later page. Load one more page when the end of the list becomes visible. Stop at the last page. Reset the list when the query, filters, category, locale, order, sort or size changes.
- While the first page of the public library loads, show skeleton cards or rows in the selected layout. Hide the skeleton shapes from assistive technology. Announce the loading status.

## Public libraries page

The website route `/public-libs` lists the public libraries, as in the
[public libraries mockup](screens/public-libraries.png). The extension has no such page.
The [Library API](library-api.md#public-libraries-list) owns the data and the order.

- The page uses the full-page layout without the category tabs. Users is the current navigation item. In the mobile layout, the header shows the page title.
- Share my library opens `/settings#public-library`. Settings scrolls to the Public library section when the account is ready. A signed-out user sees the top of Settings with the sign-in button.
- The search field finds usernames. The Sort select has Recently updated, Most titles and Username. Keep the search text and the sort in the URL. Omit default values. Do not carry them to other screens.
- Each card shows the first letter, the username, the relative date of the last change, the number of titles in each category, a maximum of five posters and the title that the owner watches now. If the owner watches nothing, omit that line. Show an empty space for a missing poster.
- A card opens `/u/:username`. The link name is the username.
- Show more at the end of the list loads the next page. Show it only when a next page exists. If the next page fails, keep the cards and the button, and show an error.
- While the first page loads, show skeleton cards. Hide the skeleton shapes from assistive technology. Announce the loading status.
- If the first page fails, show the load failure with Refresh.
- If no library matches the search, or no public library exists, show a message.

## Website home page

The [desktop mockup](screens/home.png) and the [mobile mockup](screens/home-mobile.png)
define the layout of the website root `/`. The extension full page has no home page.
[NAV-06](functionality.md#2-surfaces-and-navigation) owns the route.

| Section        | Required behavior                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header         | Logo, Features, Public libraries and Web library links, and Add to Chrome. On narrow screens, show the logo, Web library and a menu button for the links. |
| Hero           | Title, description, Add to Chrome, Open web library, and the popup preview.                                                                               |
| How it works   | Three numbered steps.                                                                                                                                     |
| Features       | Six feature cards. Features and the menu link go to this section.                                                                                         |
| Share          | Public library text, the sample public libraries and Browse public libraries. Public libraries and the menu link go to this section.                      |
| Call to action | Add to Chrome and Open web library on a colored panel.                                                                                                    |
| Footer         | Logo, Web library, Public libraries and Settings links, and the language control.                                                                         |

- The popup preview shows the real popup on the Page tab with sample data. The sample is one saved anime entry that holds the sample page link. The preview is read-only: it does not take focus or clicks, does not save and does not send catalog requests. It follows the selected language and theme.
- Add to Chrome opens the [Chrome Web Store page](https://chromewebstore.google.com/detail/poiackckjbminlmppejhfkmjkfpfegkd) in a new tab.
- Open web library and Web library open `/library/anime`. Settings opens `/settings`.
- On narrow screens, replace Add to Chrome with a note: the extension runs in Chrome on a computer. Show Open web library and "Copy link to install on computer". The copy action puts the Chrome Web Store address on the clipboard and announces the result.
- An address with a section anchor, such as `/#features` or `/#share`, opens the page at that section. Section links scroll smoothly. When the user asks for reduced motion, they jump.
- The menu button shows and hides the header links. It sets `aria-expanded`. A link selection and Escape close the menu.
- The Share section shows three sample public libraries: vik with 265 titles, mira with 148 titles and kenji with 93 titles. Each sample shows the first letter, the username and the number of titles. The samples are an illustration. They are not links and send no requests.
- Browse public libraries opens `/public-libs`.
- The language control changes the interface language, as in Settings. The page follows the selected theme.
