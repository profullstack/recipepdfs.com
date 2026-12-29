import type { Metadata } from 'next';
import { PricingView } from '@/components/PricingView';
import { getCurrentUser } from '@/lib/session';
import { listPublishedCookbooks } from '@/lib/store';

/**
 * /pricing for people. A client that asks for JSON never reaches this page:
 * the proxy hands it /pricing.json.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pricing | RecipePDFs.com',
  description:
    'What cookbooks cost on RecipePDFs.com and how to buy one, plus the free request allowance and the day pass tiers.',
};

export default async function PricingPage() {
  const [cookbooks, user] = await Promise.all([listPublishedCookbooks(), getCurrentUser()]);
  return <PricingView cookbooks={cookbooks} signedIn={Boolean(user)} />;
}
