import Link from 'next/link';
import { checkoutAmountUsd, MIN_CHECKOUT_USD } from '@/lib/coinpay-client';
import { formatPrice } from '@/lib/format';
import { paidTiers, TIERS, windowMs } from '@/lib/rate-limit';
import type { Cookbook } from '@/lib/types';

/** How many paid cookbooks the page lists before pointing at /browse. */
const MAX_LISTED = 12;

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/**
 * The body of /pricing: what a cookbook costs and where to buy it, and the
 * request-rate tiers with the day pass that raises them.
 *
 * Every number is read where the money is taken: a cookbook's charge from
 * checkoutAmountUsd (what /api/purchase sends to CoinPay), the tiers from
 * TIERS (what the proxy meters and the gateway sells).
 *
 * `cookbooks` are the published ones. `signedIn` only changes where a buy
 * link points: the cookbook's Pay form, or CoinPay sign-in on the way to it,
 * as on the cookbook page itself.
 */
export function PricingView({ cookbooks, signedIn }: { cookbooks: Cookbook[]; signedIn: boolean }) {
  const paid = cookbooks.filter((cookbook) => cookbook.priceUsd > 0);
  const freeCount = cookbooks.length - paid.length;
  const listed = paid.slice(0, MAX_LISTED);

  const per = windowMs === 60_000 ? 'per minute' : `per ${Math.round(windowMs / 1000)}s`;
  // The pass page at /crawl sells the cheapest paid tier, as the proxy does.
  const entry = paidTiers()[0];

  return (
    <main className="layout">
      <div>
        <div className="eyebrow">Pricing</div>
        <h1>Cookbook prices and access tiers</h1>
        <p className="lead">
          Each cookbook is priced by its publisher and paid for once. Reading the site and the recipe
          API is free up to a request rate, and a day pass raises it.
        </p>
      </div>

      <section className="card card-pad" id="cookbooks">
        <h2>Cookbooks</h2>
        <p className="muted">
          Published now: {freeCount} free, {paid.length} paid. Free cookbooks download without an
          account. Buying a paid cookbook needs a CoinPay sign-in. Pay with crypto (USDC, USDT, BTC,
          ETH, SOL and more) or PayPal on the CoinPay checkout page. Checkout charges the listed
          price rounded up to a whole cent, and at least {formatPrice(MIN_CHECKOUT_USD)}.
        </p>
        {listed.length ? (
          <table className="table">
            <thead>
              <tr>
                <th>Cookbook</th>
                <th>Price</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {listed.map((cookbook) => {
                const charge = checkoutAmountUsd(cookbook.priceUsd);
                return (
                  <tr key={cookbook.id}>
                    <td>
                      <Link href={`/cookbooks/${cookbook.slug}`}>{cookbook.title}</Link>
                    </td>
                    <td>
                      <span className="price">{formatPrice(charge)}</span> one time
                      {charge !== cookbook.priceUsd ? (
                        <>
                          <br />
                          <span className="muted">Listed at {formatPrice(cookbook.priceUsd)}</span>
                        </>
                      ) : null}
                    </td>
                    <td>
                      {signedIn ? (
                        <Link className="button small" href={`/cookbooks/${cookbook.slug}`}>
                          Buy
                        </Link>
                      ) : (
                        <a
                          className="button small"
                          href={`/api/coinpay/connect?next=/cookbooks/${cookbook.slug}`}
                        >
                          Sign in to buy
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p>No paid cookbooks are published right now.</p>
        )}
        {paid.length > listed.length ? (
          <p className="muted">
            Showing the {listed.length} newest of {paid.length} paid cookbooks.
          </p>
        ) : null}
        <div className="actions">
          <Link className="button secondary" href="/browse">
            Browse all cookbooks
          </Link>
        </div>
      </section>

      <section className="card card-pad" id="access">
        <h2>Request rate and day passes</h2>
        <p className="muted">
          Access is limited by request rate, not by identity. Every caller reads free up to the free
          allowance. A paid pass raises the limit for a day.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>Tier</th>
              <th>Requests</th>
              <th>Price</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {TIERS.map((tier) => (
              <tr key={tier.id}>
                <td>{tier.name}</td>
                <td>
                  {tier.limit.toLocaleString('en-US')} {per}
                </td>
                <td>
                  {tier.priceCents === 0 ? (
                    'Free'
                  ) : (
                    <>
                      <span className="price">{usd(tier.priceCents)}</span> per day
                    </>
                  )}
                </td>
                <td>
                  {tier.priceCents === 0 ? (
                    <span className="muted">No signup</span>
                  ) : tier.id === entry?.id ? (
                    <a className="button small" href="/crawl">
                      Buy a day pass
                    </a>
                  ) : (
                    <span className="muted">Offered in the 402 response when a pass reaches its limit</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">
          Over the allowance the response is 402 with an x402 offer for the next tier, paid in USDC and
          settled by CoinPay. Pay it and the response holds a pass. Send the pass as the x-crawl-pass
          header, or as Authorization: Bearer &lt;pass&gt;.
        </p>
        <p className="muted">
          The same tiers as JSON: request /pricing with the header Accept: application/json, or read{' '}
          <a href="/pricing.json">/pricing.json</a>.
        </p>
      </section>
    </main>
  );
}
