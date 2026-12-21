import type { Metadata } from 'next';
import Link from 'next/link';
import { AnnouncementBar, Header, Footer, TrustStrip } from '@/components/Chrome';
import { ProductCard, BundleCard, NameChanges, HowItWorks, Reviews, Faq, FinalCta } from '@/components/Blocks';
import { FreeCheckForm } from '@/components/FreeCheckForm';
import { ArrowRight } from '@/components/icons';
import { liveProducts, PRODUCTS, rupees } from '@/lib/config/products';
import { SITE } from '@/lib/config/site';
import { currentSale, longDate, SHOW_SALE_END_DATE } from '@/lib/config/sales';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://astrorishi.org';

function homeJsonLd() {
  const products = liveProducts();
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'AstroRishi',
      url: BASE,
      logo: `${BASE}/logo-tile.png`,
      description: 'Personalised numerology and Vedic astrology reports delivered by email.',
      contactPoint: {
        '@type': 'ContactPoint',
        telephone: `+91-${SITE.whatsapp}`,
        contactType: 'customer service',
        availableLanguage: ['English', 'Hindi'],
      },
      sameAs: [SITE.whatsappLink],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'AstroRishi',
      url: BASE,
      description: 'Answer a few short questions and receive a detailed report worked out from your own name, birth date and situation.',
      inLanguage: 'en-IN',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'AstroRishi Reports',
      itemListElement: products.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: {
          '@type': 'Product',
          name: `${p.name} Report`,
          description: p.promise,
          url: `${BASE}/reports/${p.slug}`,
          offers: { '@type': 'Offer', priceCurrency: 'INR', price: p.price.toFixed(2), availability: 'https://schema.org/InStock' },
        },
      })),
    },
  ];
}

export default function Home() {
  const products = liveProducts();
  const sale = currentSale();
  return (
    <>
      {homeJsonLd().map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      ))}
      <AnnouncementBar />
      <Header current="/" />
      <main>
        <section className="ruled border-b border-rule">
          <div className="wrap grid gap-12 py-12 lg:grid-cols-[1.08fr_428px] lg:gap-[76px] lg:py-16">
            <div className="flex flex-col gap-6">
              <div className="flex items-center gap-3">
                <span className="h-0.5 w-8 bg-sindoor" />
                <span className="lbl text-sindoor">Personalised reports · from ₹99</span>
              </div>
              <h1 className="disp text-[42px] leading-[1.02] sm:text-[56px] lg:text-[70px]">
                Is your name working <span className="text-sindoor">against</span> you?
              </h1>
              <p className="max-w-[46ch] text-[17px] leading-relaxed text-ink-2 lg:text-[19px]">
                Answer a few short questions and get a detailed report worked out from your own name, birth date and
                situation — not a horoscope everyone else is reading.
              </p>
              <div className="flex flex-wrap items-center gap-3.5">
                <Link href="/check" className="btn">Check my name free <ArrowRight size={17} /></Link>
                <Link href="/reports" className="btn-o">See both reports</Link>
              </div>
              <dl className="mt-2 flex flex-wrap gap-7 border-t border-rule pt-5">
                <Stat label="Delivery" value="Instant" />
                <Stat label="Sent via" value="Email" />
                <Stat label="From" value="₹99" />
              </dl>
            </div>
            <FreeCheckForm />
          </div>
        </section>

        <TrustStrip />

        <section className="wrap py-16 lg:py-20">
          <div className="flex flex-col justify-between gap-6 border-b-[1.5px] border-ink pb-5 lg:flex-row lg:items-end lg:gap-10">
            <div className="flex flex-col gap-2.5">
              <span className="lbl text-sindoor">The catalogue</span>
              <h2 className="disp text-[32px] leading-tight lg:text-[44px]">Pick the report that fits your question.</h2>
            </div>
            <div className="flex flex-col gap-1.5 pb-1">
              {sale && (
                <span className="inline-flex items-center gap-2 whitespace-nowrap border border-sindoor px-3 py-1.5 font-mono text-[10px] uppercase tracking-[.14em] text-sindoor">
                  {sale.name}{SHOW_SALE_END_DATE ? ` — ends ${longDate(sale.until)}` : ''}
                </span>
              )}
              <p className="max-w-[34ch] text-[15px] text-ink-2">
                Every report lists exactly what you receive before you pay.
              </p>
            </div>
          </div>
          <div className="grid gap-px border-b border-rule bg-rule lg:grid-cols-2">
            {products.filter((p) => p.slug !== 'kundli' && p.slug !== 'both').map((p) => <ProductCard key={p.slug} p={p} />)}
            <BundleCard p={PRODUCTS.both} />
            <ProductCard p={PRODUCTS.kundli} />
          </div>
        </section>

        <NameChanges />
        <HowItWorks />
        <Reviews />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dd className="disp text-[27px] leading-tight">{value}</dd>
      <dt className="lbl">{label}</dt>
    </div>
  );
}
