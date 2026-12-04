/**
 * Shared JSON-LD builders. Everything here must match what the page shows:
 * prices come from data/plans.ts (which mirrors the platform's billing
 * configuration), and nothing is added that the site does not state.
 */
import { site } from '../data/site';
import { plans, type Plan } from '../data/plans';

export const orgId = `${site.url}/#organization`;

function offer(p: Plan) {
  const monthly = p.kind === 'Monthly';
  const amount = p.calc?.base ?? 995;
  const from = /^From /i.test(p.price);
  return {
    '@type': 'Offer',
    name: p.name,
    url: `${site.url}/pricing#${p.id}`,
    priceCurrency: 'USD',
    priceSpecification: {
      '@type': monthly ? 'UnitPriceSpecification' : 'PriceSpecification',
      priceCurrency: 'USD',
      ...(from ? { minPrice: amount } : { price: amount }),
      ...(monthly ? { unitText: 'MONTH', referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' } } : {}),
    },
    description: p.summary,
  };
}

/** The rapid prototyping service, with an offer per engagement at its published price. */
export function serviceLd(path: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'Rapid software prototyping',
    serviceType: 'Software prototyping',
    url: `${site.url}${path}`,
    provider: { '@id': orgId },
    description:
      'Functional, interactive software prototypes on realistic synthetic data, built by experienced engineers so organizations can try an idea before investing in full development.',
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Praxis RPT engagements',
      itemListElement: plans.map(offer),
    },
  };
}

/** Home → … → current page. `trail` excludes Home. */
export function breadcrumbLd(trail: { name: string; path: string }[]) {
  const items = [{ name: 'Home', path: '/' }, ...trail];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: new URL(it.path, site.url).toString(),
    })),
  };
}
