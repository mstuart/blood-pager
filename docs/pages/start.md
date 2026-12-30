# Get started

Build the next request URL for an HTTP API that uses cursors, offsets, page numbers, or `Link` headers. Fetch each page with your own Blood client. This example runs as a native test without a live server.

## Install in an application

Use [Blood 0.0.27](https://github.com/anomalyco/blood/releases/tag/v0.0.27), Git, and a C compiler supported by Blood. The library has no package dependencies and requires no capabilities.

If you already have a Blood application, open its root directory and skip the setup block. To try the example in a new directory, create a package named `examples`.

```sh
mkdir examples
cd examples
git init
printf '%s\n' 'Package { name: "examples", toolchain: "0.0.27", caps: [] }' > package.blood
```

Add the public Git dependency at a fixed revision. Allow network access for the first fetch.

```sh
blood pkg add https://github.com/mstuart/blood-pager.git --name=pager --rev=f8044db0d06a5f1b832f4f8eb5a67cc592f823fe
```

Check that `package.blood` lists `pager` and that `package.lock` records the revision. Commit both files together in a shared application.

## Advance a cursor

Save this test as `cursor_tests.blood` next to the new manifest. For an existing application, use its source directory and change `namespace examples` to match the package name.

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

Check the package and run the test from the application root.

```sh
blood check --frozen
blood test --engine native --frozen
```

The new package should report one passing test. The second URL keeps the language filter and encodes the raw token once. Passing `.None` ends the walk after two pages.

Use `current()` to get the pending URL. After a successful fetch and decode, call `advance_cursor` with the next token. Use `.None` only when the response signals the end. The test supplies those signals directly, so it makes no requests.

See the [guide](guide.md) for integration examples and the [API reference](api.md) for limits and failures.

## Run all examples

You can run the [example project](https://github.com/mstuart/blood-pager/tree/main/examples) with its own `package.blood`. Extract the example ZIP into an empty directory and run these commands there. Git needs access to GitHub for the first install.

<!-- examples -->

```sh
git init -q
blood pkg lock
blood check --frozen
blood test --engine native --frozen
```

Expect `passed=7` and `failed=0`. Once the dependencies are cached, rerun the tests with `blood test --engine native --frozen --offline`.

## Verify the package

To test the library itself, use the [public repository](https://github.com/mstuart/blood-pager) or extract the source archive below.

<!-- download -->

Run these commands from the library root.

```sh
blood check --frozen --offline
blood test --engine native --frozen --offline
bash scripts/check-examples.sh
```

The script runs the first test without capabilities, then fetches Blood's official `http` package for the integration example. Allow Git access to the official repository. The tests use local fixtures.

## Run the client example

The script above also runs the [HTTP client test](guide.md#use-the-blood-http-client). Its stub returns two separate `Link` fields on the first page. The second page has no continuation. The test checks both titles and confirms the client made exactly two requests.
