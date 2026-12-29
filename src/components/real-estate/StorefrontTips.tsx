/** Reminders for everyone who shows Mapiles properties on a MarketplacePH storefront, so buyers are never confused. */
export function StorefrontTips() {
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="tips-title" data-storefront-tips>
      <h2 id="tips-title" className="text-xl font-extrabold text-primary">Reminders for a clear and trusted storefront</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li><b>Say exactly what it is.</b> House and lot, condo, lot only or business space, and if it is for sale, for lease or pre-selling.</li>
        <li><b>Keep the price and date right.</b> If you change the price on your own copy, make sure Mapiles confirmed it.</li>
        <li><b>Keep the broker line.</b> The name and PRC license of the licensed broker, and &quot;for affiliate marketing of Mapiles Realty&quot;, stay in every post.</li>
        <li><b>Do not call yourself a broker</b> unless you have your own PRC license.</li>
        <li><b>Pre-selling?</b> Add the project&apos;s DHSUD License to Sell number before you advertise it.</li>
        <li><b>Sold or leased already?</b> Hide your copy the same day.</li>
        <li><b>Complete your store.</b> A clear photo or logo, a short introduction and a number you answer make people trust it.</li>
      </ul>
    </section>
  );
}
