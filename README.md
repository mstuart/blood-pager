# blood-pager

[![Blood checks](https://github.com/mstuart/blood-pager/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/mstuart/blood-pager/actions/workflows/check.yml)

Build the next request URL for an HTTP API that uses cursors, offsets, page numbers, or `Link` headers. Fetch each page with your own Blood client.

[Install](#install-in-an-application) · [Get started](docs/pages/start.md) · [Pagination guide](docs/pages/guide.md) · [API reference](docs/pages/api.md) · [Examples](#run-all-examples)

## Advance a cursor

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

The second URL keeps the language filter and encodes the raw token once. Passing `.None` ends the walk after two pages.

## Install in an application

Use [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27), Git, and a C compiler supported by Blood. The library has no package dependencies and requires no capabilities.

Run these commands from the directory containing your application's `package.blood`. The first fetch needs network access.

```sh
blood pkg add https://github.com/mstuart/blood-pager.git --name=pager --rev=f8044db0d06a5f1b832f4f8eb5a67cc592f823fe
blood check --frozen
```

Commit `package.blood` and `package.lock` together. To run the example, save [`cursor_tests.blood`](examples/cursor_tests.blood) in your application's source directory, match the namespace to your package name, and run `blood test --engine native --frozen`.

## Choose a continuation

Read `current()`, fetch and decode that URL, then advance once. Stop when `current()` returns `.None`. If a request fails, you can retry the same URL without changing the pager.

| Your API returns | Start with | Pass to the next call |
| --- | --- | --- |
| [An opaque token](examples/cursor_tests.blood) | `Pager.cursor` | The raw value in `advance_cursor`, or `.None` to finish |
| [A record count](examples/offset_tests.blood) | `Pager.offset` | The number received in `advance_count` |
| [A page of records](examples/pages_tests.blood) | `Pager.pages` | The count in `advance_count`. A continuation increments the page number by one. |
| [A URL or Link fields](examples/links_tests.blood) | `Pager.links` | The URL in `advance_link` or all field values in `advance_headers` |

Count-based walks continue on full pages by default. Pass `.Some(true)` or `.Some(false)` as the second argument to `advance_count` when the server explicitly indicates whether more results remain.

## Compatibility

The default budget covers 1,000 pages, including the first. An invalid continuation leaves the pending URL and count unchanged. Stop on `Cycle` or `PageLimit` and report an incomplete result. Cursor and link modes store previous tokens or URLs to detect cycles. See [limits](docs/pages/api.md#limits) and [errors](docs/pages/api.md#errors).

Link mode rejects changes to scheme, host, or effective port. Validate the starting URL and any redirects in your client before forwarding credentials. The [official HTTP package](https://github.com/anomalyco/blood/blob/v0.0.27/pkg/http/package.blood) warns against using its current TLS implementation in production.

## Run the client example

The [HTTP client test](examples/client_tests.blood) reads two pages through a stub. It checks both the request count and the order of the results. Run the example script below to try it.

## Run all examples

From the repository root, run the [example project](examples/) with its [pinned dependencies](examples/package.blood). The first run needs GitHub access.

```sh
cd examples
blood pkg lock
blood check --frozen
blood test --engine native --frozen
```

Expect `passed=7` and `failed=0`. To test local changes, return to the repository root and run `bash scripts/check-examples.sh`.

## Verify the package

Run the tests from the root of this repository.

```sh
blood check --frozen --offline
blood test --engine native --frozen --offline
bash scripts/check-examples.sh
```

The script runs the first test without capabilities, then fetches Blood's official `http` package for the integration example. Allow Git access to the official repository. The tests use local fixtures.

## Build the docs

Use Node.js 24, npm, and Info-ZIP's `zip` command. If Chromium is already installed, set `CHROMIUM_PATH` to its executable and skip the browser installation.

```sh
cd docs
npm ci --ignore-scripts
npm run check
npx playwright install chromium
npm test
npm start
```

`npm run check` runs Ultracite. `npm test` builds the site and runs the browser tests. By default, `npm start` serves `http://127.0.0.1:4173`.

## License

[MIT](LICENSE)
