import { beforeAll, afterEach, describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getRewrittenUrl, isRewrite } from 'next/experimental/testing/server';
import type { NextResponse } from 'next/server';
import { PricingView } from '@/components/PricingView';
import { checkoutAmountUsd } from '@/lib/coinpay-client';
import { formatPrice } from '@/lib/format';
import { TIERS } from '@/lib/rate-limit';
import { initialStoreData } from '@/lib/seed';
import type { Cookbook } from '@/lib/types';

/**
 * /pricing, signed out. A browser gets a server-rendered page with what a
 * cookbook costs and the link that starts buying it, plus the tiers. A client
 * that asks for JSON gets the document it always has. No network, no disk.
 */

const ORIGIN = 'https://recipepdfs.pwa.pit.world';
const BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

// What the page passes in: the published cookbooks. The seeded three (two
// free, one at $0.004) plus a paid one at a whole-cent price.
const published: Cookbook[] = [
  {
    ...initialStoreData.cookbooks[0],
    id: 'test-paid',
    title: 'Pricing Test Cookbook',
    slug: 'pricing-test-cookbook',
    priceUsd: 4.5,
  },
  ...initialStoreData.cookbooks,
];

const render = (cookbooks: Cookbook[] = published) =>
  renderToStaticMarkup(createElement(PricingView, { cookbooks, signedIn: false }));

describe('/pricing for a signed-out browser', () => {
  it('shows each paid cookbook at the amount checkout charges, with the link that starts buying it', () => {
    const html = render();
    const paid = published.filter((c) => c.priceUsd > 0);
    expect(paid.map((c) => c.slug)).toEqual(['pricing-test-cookbook', 'tiny-bakery-notebook']);

    for (const cookbook of paid) {
      expect(html).toContain(cookbook.title);
      // The same function /api/purchase uses for the CoinPay session amount.
      expect(html).toContain(`>${formatPrice(checkoutAmountUsd(cookbook.priceUsd))}</span> one time`);
      // Signed out, buying starts at CoinPay sign-in and returns to the cookbook's Pay form.
      expect(html).toContain(`href="/api/coinpay/connect?next=/cookbooks/${cookbook.slug}"`);
    }
    expect(html).toContain('>$4.50</span> one time');
    expect(html.match(/Sign in to buy/g)).toHaveLength(paid.length);
  });

  it('says when checkout charges more than the listed fraction of a cent', () => {
    const html = render();
    // The seeded Tiny Bakery Notebook is listed at $0.004; CoinPay's smallest session is $0.01.
    expect(html).toContain('>$0.01</span> one time');
    expect(html).toContain('Listed at $0.0040');
    expect(html.match(/Listed at/g)).toHaveLength(1);
  });

  it('gives a free cookbook no price and no buy link', () => {
    const html = render();
    const free = published.filter((c) => c.priceUsd <= 0);
    expect(free).toHaveLength(2);
    for (const cookbook of free) {
      expect(html).not.toContain(cookbook.title);
      expect(html).not.toContain(`/cookbooks/${cookbook.slug}`);
    }
    expect(html).toContain('Published now: 2 free, 2 paid.');
  });

  it('shows no cookbook price or buy link when nothing paid is published', () => {
    const html = render(published.filter((c) => c.priceUsd <= 0));
    expect(html).toContain('No paid cookbooks are published right now.');
    expect(html).not.toContain('one time');
    expect(html).not.toContain('/api/coinpay/connect');
    expect(html).toContain('href="/browse"');
  });

  it('sends a signed-in buyer straight to the cookbook and its Pay form', () => {
    const html = renderToStaticMarkup(createElement(PricingView, { cookbooks: published, signedIn: true }));
    expect(html).not.toContain('/api/coinpay/connect');
    expect(html).toContain('href="/cookbooks/pricing-test-cookbook">Buy</a>');
  });

  it('shows the free allowance and the day pass tiers from TIERS, and one pass page link', () => {
    const html = render();
    for (const tier of TIERS) {
      expect(html).toContain(`<td>${tier.name}</td>`);
      expect(html).toContain(`${tier.limit.toLocaleString('en-US')} per minute`);
      if (tier.priceCents > 0) {
        expect(html).toContain(`>$${(tier.priceCents / 100).toFixed(2)}</span> per day`);
      }
    }
    expect(html).toContain('<td>100 per minute</td>');
    expect(html).toContain('>$1.00</span> per day');
    expect(html).toContain('>$5.00</span> per day');
    // /crawl sells the cheapest paid tier only, so it is the only buy link here.
    expect(html.match(/href="\/crawl"/g)).toHaveLength(1);
    expect(html).toContain('Buy a day pass');
  });
});

describe('/pricing content negotiation', () => {
  let proxy: (r: Request) => Promise<NextResponse>;
  const savedSiteUrl = process.env.SITE_URL;

  beforeAll(async () => {
    process.env.COINPAY_X402_KEY = 'cp_live_test_crawl_key';
    process.env.CRAWL_PAY_TO = '0xCC3b072391AE7A8d10cF00DdC5F61DB2cA5541E5';
    const { NextRequest } = await import('next/server');
    const mod = await import('../../proxy');
    proxy = (r: Request) => mod.proxy(new NextRequest(r)) as Promise<NextResponse>;
  });

  afterEach(() => {
    if (savedSiteUrl === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = savedSiteUrl;
  });

  const ask = (pathname: string, accept?: string) =>
    proxy(new Request(`${ORIGIN}${pathname}`, { headers: accept ? { accept } : {} }));

  it('lets a browser, a bare client and a wildcard client through to the page', async () => {
    for (const accept of [BROWSER_ACCEPT, undefined, '*/*', 'text/html, application/json']) {
      const res = await ask('/pricing', accept);
      expect(res.status).toBe(200);
      expect(isRewrite(res)).toBe(false);
      expect(res.headers.get('x-middleware-next')).toBe('1');
    }
  });

  it('hands a client that asks for JSON the JSON route, at the same address', async () => {
    for (const accept of ['application/json', 'application/json, text/plain, */*', 'Application/JSON;q=0.9']) {
      const res = await ask('/pricing', accept);
      expect(res.status).toBe(200);
      expect(isRewrite(res)).toBe(true);
      expect(getRewrittenUrl(res)).toBe(`${ORIGIN}/pricing.json`);
      expect(res.headers.get('x-ratelimit-tier')).toBe('free');
    }
  });

  it('rewrites nothing else', async () => {
    for (const pathname of ['/', '/browse', '/pricing.json', '/pricing/extra']) {
      expect(isRewrite(await ask(pathname, 'application/json'))).toBe(false);
    }
  });

  it('serves the JSON document unchanged', async () => {
    process.env.SITE_URL = ORIGIN;
    const { GET } = await import('@/app/pricing.json/route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    expect(res.headers.get('vary')).toBe('accept');
    // Byte for byte what /pricing answered before it became a page.
    expect(await res.text()).toBe(
      '{"model":"Access is limited by request rate, not by identity. Every caller reads free up to the free allowance; a paid pass raises the ceiling for a day.","window":"60s","tiers":[{"id":"free","name":"Free","requestsPerMinute":100,"priceUsdPerDay":0,"buy":null},{"id":"standard","name":"Standard","requestsPerMinute":1000,"priceUsdPerDay":1,"buy":"https://recipepdfs.pwa.pit.world/crawl"},{"id":"bulk","name":"Bulk","requestsPerMinute":10000,"priceUsdPerDay":5,"buy":"https://recipepdfs.pwa.pit.world/crawl"}],"howToPay":{"protocol":"x402 v2, settled by CoinPay in USDC","flow":"Exceed the free allowance and the 402 carries the offer. Pay it and the 200 response body holds a pass.","present":"Send the pass as the x-crawl-pass header, or as Authorization: Bearer <pass>.","multiDay":"https://recipepdfs.pwa.pit.world/crawl?days=7"},"note":"Rate headers (x-ratelimit-limit, -remaining, -reset, -tier) are on every response, so you can pace yourself rather than discovering the ceiling by hitting it.","contact":"support@recipepdfs.com"}',
    );
  });
});
