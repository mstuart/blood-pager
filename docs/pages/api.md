# API reference

All constructors and advance methods can fail with `pager.Error`. Use `?` to propagate the error or `try` to inspect it. The package requires no capabilities.

## Constructors

Each constructor returns a new `pager.Pager`. Supply an absolute HTTP or HTTPS URL. Numeric arguments are `u64`. The default `max_pages` is 1,000 and includes the first response.

| Call in the `pager` namespace                                                                       | Behavior                                                                            |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Pager.cursor(url, key = "cursor", start = .None, max_pages = 1000)`                                | Replace the managed key with an optional raw `str` token. Omit the key for `.None`. |
| `Pager.offset(url, limit, start = 0, offset_key = "offset", limit_key = "limit", max_pages = 1000)` | Emit an offset and a positive record limit.                                         |
| `Pager.pages(url, size, start = 1, page_key = "page", size_key = "size", max_pages = 1000)`         | Emit a page number and a positive page size.                                        |
| `Pager.links(url, max_pages = 1000)`                                                                | Start at the supplied URL and accept same-origin continuations.                     |

The URL and key arguments are `str` values. Pass cursor `start` as `Option<str>` and numeric `start` as `u64`. Query-based constructors replace every occurrence of their managed keys. They compare decoded parameter names, preserve the order of unrelated fields, and omit the fragment. A start of `.Some("")` includes a cursor with an empty value.

## State

| Method        | Result                                                                               |
| ------------- | ------------------------------------------------------------------------------------ |
| `current()`   | A copy of the pending URL as `Option<str>`. Returns `.None` after normal completion. |
| `completed()` | The number of accepted responses as `u64`. Includes the last page.                   |

`remaining()` counts the pending request and all unused slots as a `u64`. Early completion returns zero. `position()` returns the pending page number or offset as `Option<u64>` and returns `.None` in cursor mode, link mode or after completion.

You can read state repeatedly. A failed advance preserves all values. Discard the instance to cancel a walk. An in-flight request belongs to the client.

## Advance methods

| Method                                                  | Next request                                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `advance_cursor(token: Option<str>)`                    | Encode the token as one query value. `.None` ends the walk.                                              |
| `advance_count(count: u64, more: Option<bool> = .None)` | Add the actual count to the offset or increment the page number. By default, only a full page continues. |
| `advance_link(target: Option<str>)`                     | Resolve a URL reference. `.None` ends the walk.                                                          |
| `advance_headers(values: [str])`                        | Follow the single unanchored `next` link. If absent, finish.                                             |

An advance mutates the pager in place. The method must match the constructor. Once a terminal page succeeds, further advances fail with `Finished`.

For `advance_count`, the returned count must be at most the requested size. Pass `.Some(false)` to end even on a full page. Pass `.Some(true)` to continue after a short page. When the count is zero, only page-number mode can continue. It increments the page number by one.

Use `advance_total(count: u64, total: u64)` in offset mode when the server supplies an absolute record total. The total includes items before the starting offset. A count past the total, an offset past the total or zero progress with records remaining fails with `InvalidCount`.

Use `advance_page(count: u64, last: u64)` in page mode when the server supplies an inclusive last page number. A last page behind the current position fails with `InvalidCount`. Both methods still enforce page size and budget.

## Link selection

`link_for(values: [str], relation: str)` selects an unresolved target for one relation. `advance_relation(values: [str], relation: str)` follows it with the same checks as `advance_headers` and finishes if absent. Use `preview_link(target: str)` on a link pager to resolve a target and check origin, cycle and page budget without recording a visit. The result is a request URL and can contain sensitive query values.

Empty explicit ports such as `https://api.example:/items` fail with `InvalidUrl` for both initial and continuation URLs.

`pager.next_link(values: [str])` returns `Option<str>` and can fail with `InvalidLink`. It selects the unresolved target. Use `advance_headers` when you also need URL validation and origin checks.

The parser follows a strict subset of [RFC 8288](https://www.rfc-editor.org/rfc/rfc8288#section-3). Each nonempty link needs exactly one `rel` parameter. Quoted relation lists, quoted commas, escaped quotes, and multiple field lines are supported. Links with `anchor` use another explicit context and are skipped. Multiple eligible targets fail, even when their text is identical. The parser ignores empty list elements. It rejects duplicate `anchor` parameters and the extended names `rel*` and `anchor*`. An empty target `<>` selects the empty reference. Resolving that reference returns the current request URL.

## Limits

- URLs, cursor inputs, and query keys have a 65,536-byte ceiling. Encoded request URLs must fit as well.
- Link input allows 256 field lines, 16,384 bytes per line, 65,536 bytes total, and 256 parsed links.
- The final allowed page must terminate. A continuation beyond the budget fails with `PageLimit`. The pending page stays available for inspection.
- Cursor and link modes retain previous tokens or serialized URLs for cycle detection. Memory use grows with their total size. Set a smaller page limit for large tokens. Count-based modes keep no history.
- URL comparisons use the normalized scheme, host, and port. Fragments never enter a request. Different query orderings can identify different URLs. Use a [page budget](guide.md#set-a-page-budget) even when cycle detection is active.

## Errors

| `pager.Error`  | Action                                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidUrl`   | Check the absolute start URL or relative target. Remove credentials, raw whitespace, backslashes, malformed escapes, and port zero. |
| `UrlTooLong`   | Shorten the URL, key, or token. Account for percent encoding.                                                                       |
| `CrossOrigin`  | Stop. The next URL changes the scheme, host, or port.                                                                               |
| `InvalidLink`  | Check the complete fields for syntax, duplicate next links, or oversized input.                                                     |
| `InvalidKey`   | Choose nonempty, distinct query parameter names.                                                                                    |
| `InvalidSize`  | Request at least one record per page.                                                                                               |
| `InvalidCount` | Check the returned count against the requested size. An offset needs positive progress when more results remain.                    |
| `PageLimit`    | Supply a positive budget and check how the API reports its final page.                                                              |
| `Cycle`        | Stop following a previously seen token or URL.                                                                                      |
| `Overflow`     | The next offset or page number exceeds `u64`.                                                                                       |
| `WrongMode`    | Use the advance method that matches the constructor.                                                                                |
| `Finished`     | The walk has ended. Create a new pager to start over.                                                                               |

See the [pagination guide](guide.md) for complete tests.
