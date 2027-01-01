# Pagination

Use one pager per result set. Choose the constructor that matches the API, then advance only after you have a usable response. [Install the package](start.md) to run the examples.

## Choose a strategy

| When the response gives you  | Start with     | Advance with      |
| ---------------------------- | -------------- | ----------------- |
| An opaque continuation token | `Pager.cursor` | `advance_cursor`  |
| A count and a record offset  | `Pager.offset` | `advance_count`   |
| A count and a page number    | `Pager.pages`  | `advance_count`   |
| A URL in a response body     | `Pager.links`  | `advance_link`    |
| One or more `Link` fields    | `Pager.links`  | `advance_headers` |

Call `current()` to get the pending URL. Fetch and decode that page, then call the matching advance method once. Each successful advance counts one page. Stop when `current()` returns `.None`, or leave the loop early. Creating or dropping a pager performs no I/O.

## Preserve opaque cursors

Pass the raw token from the API. If you percent-encode it first, the pager will encode the percent signs again. An empty string sends an empty query parameter. Translate an empty sentinel to `.None` if that is how your API signals completion.

```blood
namespace examples

test "encode an opaque cursor once" {
    let walk = pager.Pager.cursor("https://api.test/books?lang=en", "after")?
    assert walk.current() == .Some("https://api.test/books?lang=en")
    walk.advance_cursor(.Some("a+b/2="))?
    assert walk.current() == .Some("https://api.test/books?lang=en&after=a%2Bb%2F2%3D")
    walk.advance_cursor(.None)?
    assert walk.current() == .None
    assert walk.completed() == 2u64
}
```

The constructor replaces all existing instances of the managed key. It decodes names for comparison, so `after` and `%61fter` name the same parameter. Unrelated query fields keep their order and duplicates. Names must decode as UTF-8. Blood normalizes URL spelling, so sign the final request URL after pagination. When resuming, supply the starting token explicitly.

## Handle short pages

Offset mode advances by the actual record count. A service might return 12 records against a requested limit of 50 and still have more. Pass its explicit `has_more` signal when available.

```blood
namespace examples

test "advance by the number of records received" {
    let walk = pager.Pager.offset("https://api.test/books", 50)?
    walk.advance_count(12, .Some(true))?
    assert walk.current() == .Some("https://api.test/books?offset=12&limit=50")
    walk.advance_count(4)?
    assert walk.current() == .None
}
```

An offset cannot advance by zero. In page mode the page number always advances by one, including on an empty page when the server says to continue. Pass a start of `0` for a zero-based API.

```blood
namespace examples

test "read a zero-based API" {
    let walk = pager.Pager.pages("https://api.test/books", 25, 0)?
    assert walk.current() == .Some("https://api.test/books?page=0&size=25")
    walk.advance_count(25)?
    assert walk.current() == .Some("https://api.test/books?page=1&size=25")
    walk.advance_count(25, .Some(false))?
    assert walk.current() == .None
}
```

Without an explicit flag, a full page schedules another request. If the result count is an exact multiple of the page size, you may need one final request to discover an empty page.

## Follow Link fields

Pass complete field values in wire order. Splitting on commas breaks URLs and quoted parameters. The pager resolves a relative reference against the current request URL, strips fragments, and checks the origin before scheduling a request.

```blood
namespace examples

test "follow a relative link" {
    let walk = pager.Pager.links("https://api.test/books", 2)?
    let links: Vec<str> = ["<?page=2>; rel=next; title=\"Books, continued\""]
    walk.advance_headers(links.view_of())?
    assert walk.current() == .Some("https://api.test/books?page=2")
    walk.advance_link(.None)?
    assert walk.completed() == 2u64
}
```

If a JSON body already supplies the target, pass it directly to `advance_link`. Use `.None` when the field is absent. An empty URL reference points back to the current page and triggers cycle detection.

## Use the Blood HTTP client

After you [verify the package](start.md#verify-the-package), inspect the two requests in this test. This test uses the official client's stub. The first route returns two separate `Link` fields. The second matches the query string and ends the walk.

```blood
namespace examples

test "follow two pages through the Blood HTTP client" {
    provide { http.Client.Stub(http.ClientStubConfig.empty()) } {
        let fields = http.ClientHeaders.new()
        fields.append("Link", "</books>; rel=first")?
        fields.append("link", "<?page=2>; rel=next")?
        http.ClientStubCtrl.add_route(http.StubRoute.ok(
            .Get, .Target { target: "/books" }, 200u16,
            move fields, std.bytes.of_str("A"),
        ))
        http.ClientStubCtrl.on(.Get, .Target { target: "/books?page=2" }, 200u16, "B")

        let walk = pager.Pager.links("https://api.test/books", 5)?
        let titles: Vec<str> = []
        while walk.current() is .Some(url) {
            let request = http.ClientRequest.get(url).with_max_response_bytes(65536)
            let response = http.Client.execute(request)?.filter_status_ok()?
            let links: Vec<str> = []
            for field in response.headers.entries() {
                if std.text.eq_ignore_ascii_case(field.name, "link") {
                    links.push(std.text.from_utf8_slice(field.value.view_of())?)
                }
            }
            let title = response.text()?
            walk.advance_headers(links.view_of())?
            titles.push(move title)
        }
        assert titles.len() == 2u64
        assert titles[0] == "A" && titles[1] == "B"
        assert http.ClientStubCtrl.requests().len() == 2u64
    }
}
```

Reading raw entries lets decoding fail if a field contains invalid UTF-8. The convenience method `get_all` in Blood 0.0.27 [omits values it cannot decode](https://github.com/anomalyco/blood/blob/v0.0.27/pkg/http/client/headers.blood). Dropping a malformed continuation could silently truncate a result set.

## Recover from a failure

A failed request leaves the pager untouched. Retry the URL from `current()` with a bounded retry policy. For an invalid continuation, stop and report the [error](api.md#errors). Repeating the same malformed input cannot fix it.

```blood
namespace examples

test "reject a new origin without changing the pending request" {
    let walk = pager.Pager.links("https://api.test/books")?
    let result = try walk.advance_link(.Some("https://other.test/page"))
    assert result is .Err(.CrossOrigin)
    assert walk.current() == .Some("https://api.test/books")
    assert walk.completed() == 0u64
}
```

## Set a page budget

A budget of one allows the first page if it ends the walk. If the response advertises another page, the advance fails. In this example the client has received a page, but the pager has accepted zero pages.

```blood
namespace examples

test "stop when another page would exceed the budget" {
    let walk = pager.Pager.links("https://api.test/books", 1)?
    let result = try walk.advance_link(.Some("?page=2"))
    assert result is .Err(.PageLimit)
    assert walk.current() == .Some("https://api.test/books")
    assert walk.completed() == 0u64
}
```

Report the partial result or restart with a larger budget after checking the API's stopping rule. Use a separate retry budget for network failures. A fetch without a successful advance consumes no pages.

## Protect credentials

The same-origin check covers URLs the pager produces. Apply your own allowlist to the starting URL. Disable automatic redirects when following relative links. A redirect can change the base URL, and the pager only knows the URL from `current()`. If your client follows redirects, validate each hop before forwarding credentials and resolve relative targets against the final response URL before calling `advance_link`. Set client timeouts and response size limits separately. Never log raw cursor tokens.

Blood's [HTTP package](https://github.com/anomalyco/blood/blob/v0.0.27/pkg/http/package.blood) labels its TLS implementation pre-alpha. Use a transport you trust for production traffic.

## Use an explicit endpoint

Suppose a walk starts at offset 10, requests five items and receives only two of a total of 17. Call `advance_total(2, 17)` to request offset 12. The next five items reach the total exactly, so `advance_total(5, 17)` finishes without an extra request.

For zero-based pages, a report of four pages means the last index is three. Supply that index to `advance_page` even when a filtered intermediate page is empty. For a backwards Link walk, call `advance_relation(headers, "prev")` consistently on every response.
