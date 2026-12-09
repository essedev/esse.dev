/**
 * Tells Bing (and the other IndexNow engines) which pages the site has, read from the live
 * sitemap, so they crawl new and changed pages without waiting. The key is public by design:
 * it proves the site is ours by being served at its root, `public/<key>.txt`.
 *
 * Usage: pnpm indexnow (after a deploy)
 */
import process from 'node:process';

const HOST = 'esse.dev';
const KEY = '6fae06202e70d055b6b268613dc9ba6f';

const sitemap = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urlList.length) throw new Error('no <loc> in the sitemap');

const res = await fetch('https://api.indexnow.org/indexnow', {
	method: 'POST',
	headers: { 'content-type': 'application/json; charset=utf-8' },
	body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList })
});
console.log(`${urlList.length} URLs sent: ${res.status} ${res.statusText}`);
if (!res.ok) process.exit(1);
