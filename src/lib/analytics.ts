/**
 * Cloudflare Web Analytics, cookieless and anonymous (see the Privacy page).
 * The token comes from VITE_CF_BEACON_TOKEN at build time and is only set for
 * production, so dev servers and preview deploys stay out of the numbers.
 */
const token: string | undefined = import.meta.env.VITE_CF_BEACON_TOKEN;

export function loadAnalytics() {
	if (!token || document.querySelector('script[data-cf-beacon]')) return;
	const script = document.createElement('script');
	script.defer = true;
	script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
	script.dataset.cfBeacon = JSON.stringify({ token });
	document.body.appendChild(script);
}
