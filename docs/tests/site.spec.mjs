import { readdir, readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const routes = ["/index.html", "/start.html", "/guide.html", "/api.html"];
const mobile = { width: 375, height: 812 };

for (const route of routes) {
  test(`${route} loads without errors and fits desktop and phone screens`, async ({
    page,
  }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (response.status() >= 400) {
        errors.push(`${response.status()} ${response.url()}`);
      }
    });
    page.on("requestfailed", (request) => errors.push(request.url()));
    await page.goto(route);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("navigation").locator('[aria-current="page"]')
    ).toHaveAttribute("href", route.slice(1));
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const overflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth
      );
    expect(await overflow()).toBe(0);
    await page.setViewportSize(mobile);
    await expect(
      page.getByRole("button", { name: "Toggle navigation" })
    ).toBeVisible();
    expect(await overflow()).toBe(0);
    expect(errors).toEqual([]);
  });
}

test("every local link has a destination and each fragment names an element", async ({
  context,
  request,
}) => {
  const ids = new Map();
  const links = new Set();
  await Promise.all(
    routes.map(async (route) => {
      const page = await context.newPage();
      await page.goto(route);
      const { targets, hrefs } = await page.evaluate(() => ({
        targets: [...document.querySelectorAll("[id]")].map(
          (element) => element.id
        ),
        hrefs: [...document.links]
          .map((element) => new URL(element.href))
          .filter((url) => url.origin === location.origin)
          .map((url) => url.pathname + url.hash),
      }));
      expect(new Set(targets).size, route).toBe(targets.length);
      ids.set(route, new Set(targets));
      for (const href of hrefs) {
        links.add(href);
      }
    })
  );
  const missing = [];
  await Promise.all(
    [...links].map(async (href) => {
      const [path, hash] = href.split("#");
      const route = path === "/" ? "/index.html" : path;
      if (!(ids.has(route) || (await request.get(path)).ok())) {
        missing.push(href);
      }
      if (hash && !ids.get(route)?.has(decodeURIComponent(hash))) {
        missing.push(href);
      }
    })
  );
  expect(missing).toEqual([]);
});

test("example buttons show one program and copy its exact source", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("link", { name: "See code" }).click();
  await expect(page).toHaveURL("/#examples");
  const choices = page.getByRole("group", { name: "Choose an example" });
  const visible = page.locator(".sample:visible");
  await expect(choices.getByRole("button", { pressed: true })).toHaveText(
    "Cursor"
  );
  async function checkProgram(name, file) {
    const source = await readFile(
      new URL(`../../examples/${file}_tests.blood`, import.meta.url),
      "utf8"
    );
    const button = choices.getByRole("button", { name });
    await button.press("Enter");
    await expect(choices.getByRole("button", { pressed: true })).toHaveText(
      name
    );
    await expect(visible).toHaveCount(1);
    expect(await visible.locator("code").textContent()).toBe(source.trimEnd());
    await visible.getByRole("button", { name: "Copy code" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(source.trimEnd());
  }
  await checkProgram("Cursor", "cursor");
  await checkProgram("Offset", "offset");
  await checkProgram("Pages", "pages");
  await checkProgram("Links", "links");
});

test("theme choice persists across reloads and navigation", async ({
  page,
}) => {
  await page.goto("/");
  const root = page.locator("html");
  const toggle = page.getByRole("button", { name: "Switch theme" });
  await expect(root).toHaveCSS("color-scheme", "light");
  await toggle.click();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page.reload();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Get started" })
    .click();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await toggle.click();
  await page.reload();
  await expect(root).toHaveCSS("color-scheme", "light");
});

test("search works with slash and Escape and opens the API Limits heading", async ({
  page,
}) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Search documentation" });
  const search = dialog.getByRole("searchbox");
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Search documentation" }).click();
  await search.fill("limits");
  const result = dialog.locator('a[href="api.html#limits"]');
  await expect(result).toContainText("Limits");
  await search.press("ArrowDown");
  await expect(result).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/api.html#limits");
  await expect(
    page.getByRole("heading", { name: "Limits", exact: true })
  ).toBeInViewport();
});

test("mobile menu expands, collapses and links to the guide", async ({
  page,
}) => {
  await page.setViewportSize(mobile);
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Toggle navigation" });
  const links = page.locator("#site-nav");
  await expect(links).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(links).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(links).toBeHidden();
  await menu.press("Enter");
  await links.getByRole("link", { name: "Pagination" }).click();
  await expect(page).toHaveURL("/guide.html");
  await expect(links).toBeHidden();
});

test("the source download is a zip archive", async ({ page, request }) => {
  await page.goto("/start.html");
  const path = await page
    .getByRole("link", { name: "Download blood-pager v0.1.0" })
    .getAttribute("href");
  const result = await request.get(`/${path}`);
  expect(result.ok()).toBe(true);
  expect((await result.body()).subarray(0, 4).toString("hex")).toBe("504b0304");
});

for (const width of [320, 390, 860, 1280]) {
  test(`reference tables fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/api.html");
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const clipped = await page
      .locator(".matrix")
      .evaluateAll(
        (items) =>
          items.filter((item) => item.scrollWidth > item.clientWidth).length
      );
    expect(clipped).toBe(0);
  });
}

test("both example links serve a complete project", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const path = await page
    .getByRole("link", { name: "Download examples and package.blood" })
    .getAttribute("href");
  await page.goto("/start.html");
  await expect(
    page.getByRole("link", { name: "Download the examples" })
  ).toHaveAttribute("href", path);
  const result = await request.get(`/${path}`);
  expect(result.ok()).toBe(true);
  const bytes = await result.body();
  expect(bytes.subarray(0, 4).toString("hex")).toBe("504b0304");
  const files = await readdir("../examples");
  expect(bytes.includes("package.blood")).toBe(true);
  for (const file of files.filter((name) => name.endsWith("_tests.blood"))) {
    expect(bytes.includes(file)).toBe(true);
  }
});
