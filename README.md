# blood-pager

Page through an HTTP API with opaque cursors, offsets, page numbers, or `Link` headers. Your application owns the HTTP client, credentials, and retry policy.

Read `current()`, send the request with your client, and advance after a successful response. A failed advance leaves the same request pending. Stop early by leaving the loop.

[Get started](docs/pages/start.md) · [Pagination](docs/pages/guide.md) · [API reference](docs/pages/api.md) · [Examples](examples/)

## Verify the package

Use [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27), Git, and a C compiler supported by Blood. The package has no dependencies and requests no capabilities.

Run the following commands from the library root.

```sh
blood check --frozen --offline
blood test --engine native --frozen --offline
```

## Install in an application

Use a Git checkout of `blood-pager`. If you extracted a source archive, initialize a repository in that directory first.

```sh
git init -b main
git add -- src package.blood package.lock LICENSE
git commit -m "Import blood-pager 0.1.0"
```

From the root of your Blood application, point `lib` at that checkout and pin its current commit. Use an absolute path without spaces in the file URL.

```sh
lib=/absolute/path/to/blood-pager
blood pkg add "file://$lib" --name=pager --rev="$(git -C "$lib" rev-parse HEAD)"
blood check --frozen
```

For a shared project, replace `file://$lib` with a Git URL that every contributor and CI runner can fetch. The remote must contain the pinned commit. Commit `package.blood` and `package.lock` together.

## Advance a cursor

Save this test as `cursor_tests.blood` in the source directory of a package named `examples`. If your package has a different name, change the namespace to match.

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

Run `blood test --engine native --frozen`. The second URL preserves the language filter and encodes the raw token. Passing `.None` ends the walk after the second response.

## Run the client example

From the library root, run `bash scripts/check-examples.sh`. The script creates a temporary application, pins the current library source, and runs the examples with Blood’s official `http` package. The first run needs access to the official package repository. The tests use a stub and send no HTTP requests to an API.

The client example follows two pages, reads all `Link` fields, and checks the order of the results. The HTTP package and its capabilities belong to the example application.

## Build the docs

Use Node.js 24, npm, and Info-ZIP’s `zip` command. The site and its dependencies live in `docs/`.

```sh
cd docs
npm ci --ignore-scripts
npm run check
npx playwright install chromium
npm test
npm start
```

Open [the local site](http://127.0.0.1:4173). To use an installed Chromium, set `CHROMIUM_PATH` to its executable and skip the browser installation. `npm run check` runs Ultracite with Biome. `npm run format` applies fixes. `npm run build` writes a standalone site to `docs/dist/`. Serve that directory on any static host.

## Compatibility

Tested with Blood 0.0.27. Link mode rejects changes to the HTTP origin. Configure redirects, timeouts, and response size limits on the client separately. The [official HTTP package](https://github.com/anomalyco/blood/blob/v0.0.27/pkg/http/package.blood) warns against using its current TLS implementation in production. This library does not depend on it.

## License

[MIT](LICENSE) © 2026 mstuart.
