import { expect, test, type Page } from '@playwright/test';

const cards = (page: Page) => page.locator('main a[href*="/en/projects/"]');

// The controls are a Svelte island: until it is hydrated (Astro removes the `ssr`
// attribute) a click does nothing. With a cold server this really happens.
async function open(page: Page, path: string) {
	await page.goto(path);
	await page.locator('astro-island:not([ssr])').first().waitFor({ state: 'attached' });
}

test.describe('listing filters', () => {
	test('a tag in the URL filters the list after hydration', async ({ page }) => {
		const total = await (async () => {
			await open(page, '/en/projects');
			return cards(page).count();
		})();
		await open(page, '/en/projects?tag=Swift');
		await expect(page.getByRole('button', { name: 'Remove filter: Swift' })).toBeVisible();
		expect(await cards(page).count()).toBeLessThan(total);
	});

	test('the one search also narrows the registry and writes the query string', async ({ page }) => {
		await open(page, '/en/projects');
		await expect(page.locator('main').getByRole('searchbox')).toHaveCount(0);
		await page.locator('[data-filter]').fill('relay');
		await expect(page).toHaveURL(/q=relay/);
		await expect(cards(page)).toHaveCount(1);
	});

	test('tags: searchable multi-select driven by the keyboard', async ({ page }) => {
		await open(page, '/en/projects');
		const trigger = page.getByRole('button', { name: /^Tags/ });
		await trigger.focus();
		await page.keyboard.press('ArrowDown');
		const combo = page.getByRole('combobox');
		await expect(combo).toBeFocused();
		await combo.fill('swif');
		// The active option is the first, ordered by frequency.
		await expect(page.getByRole('option').first()).toContainText('Swift');
		await page.keyboard.press('Enter');
		await combo.fill('rust');
		await page.keyboard.press('Enter');
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		await expect(page).toHaveURL(/tag=Swift&tag=Rust/);
		await expect(page.getByRole('button', { name: 'Remove filter: Rust' })).toBeVisible();
	});

	test('projects grouped by status, the showcase first, sort single-select', async ({ page }) => {
		await open(page, '/en/projects');
		// The groups replace the status filter.
		await expect(page.getByRole('button', { name: 'Status', exact: true })).toHaveCount(0);
		const groups = page.locator('main section h2');
		await expect(groups.first()).toContainText('In progress');
		await expect(page.locator('main section').first().locator('a').first()).toContainText(
			'featured'
		);

		await page.getByRole('button', { name: /^Sort/ }).click();
		await page.getByRole('option', { name: 'Title a-z' }).click();
		await expect(page.getByRole('listbox')).toBeHidden();
		await expect(page).toHaveURL(/sort=title/);

		await page.getByRole('button', { name: 'Clear filters' }).click();
		await expect(page).toHaveURL(/\/en\/projects$/);
	});
});

test.describe('hardening', () => {
	test('pages carry a CSP meta tag and security headers', async ({ page }) => {
		const res = await page.goto('/en');
		expect(res?.headers()['x-content-type-options']).toBe('nosniff');
		expect(res?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
		const csp = await page
			.locator('meta[http-equiv="content-security-policy"]')
			.getAttribute('content');
		expect(csp).toContain("default-src 'self'");
	});

	test('the 404 page is localized and not indexable', async ({ page }) => {
		const res = await page.goto('/it/progetti/non-esiste');
		expect(res?.status()).toBe(404);
		// A Worker response: the headers come from the middleware, not from _headers.
		expect(res?.headers()['x-content-type-options']).toBe('nosniff');
		expect(res?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pagina non trovata');
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	});

	test("the weather endpoint answers Milan's sky or nothing, never an error", async ({
		request
	}) => {
		const res = await request.get('/api/weather');
		// 204 when Open-Meteo cannot be reached from here: the city then keeps its own night.
		expect([200, 204]).toContain(res.status());
		expect(res.headers()['x-content-type-options']).toBe('nosniff');
		expect(res.headers()['x-frame-options']).toBe('DENY');
		expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
		if (res.status() === 200) {
			expect(res.headers()['cache-control']).toMatch(/^public, max-age=\d+$/);
			const sky = await res.json();
			expect(sky.sunset).toBeGreaterThan(sky.sunrise);
			expect(sky.cloud).toBeGreaterThanOrEqual(0);
			expect(sky.cloud).toBeLessThanOrEqual(1);
		} else {
			expect(res.headers()['cache-control']).toBe('no-store');
		}
	});
});
