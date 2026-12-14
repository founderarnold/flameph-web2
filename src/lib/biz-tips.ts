// "Negosyo Smarts" on the signed-in Home (owner, 14 Dec 2026): a glimpse of business tips, trivia, lessons from top
// global brands and best practices, in short cards a member can flip through. Each card names where the idea comes from,
// so members can read more. Written in our own words; widely reported facts only. Add or change cards here.

export type TipKind = "tip" | "trivia" | "lesson" | "practice" | "ph";

export type BizTip = {
  id: string;
  kind: TipKind;
  title: string;
  /** The card text. For trivia this is the answer, shown after "Show the answer". */
  body: string;
  /** Trivia only: the question. */
  question?: string;
  /** What to try this week, one line. */
  tryThis?: string;
  source: string;
  sourceUrl?: string;
};

export const TIP_KINDS: Record<TipKind, { label: string; icon: string }> = {
  tip: { label: "Negosyo tip", icon: "💡" },
  trivia: { label: "Trivia", icon: "❓" },
  lesson: { label: "Lesson from a global brand", icon: "🌏" },
  practice: { label: "Best practice", icon: "✅" },
  ph: { label: "Know your PH business rules", icon: "🇵🇭" },
};

export const BIZ_TIPS: BizTip[] = [
  // Tips
  { id: "cash-separate", kind: "tip", title: "Keep business money and personal money apart",
    body: "Open a separate account or e-wallet for the business and pay yourself a fixed salary from it. Mixing the two is the most common reason small owners can't tell if they are really earning.",
    tryThis: "Write down this week's sales and expenses in one notebook or app, nothing else.", source: "DTI Negosyo Center business counselling", sourceUrl: "https://www.dti.gov.ph/" },
  { id: "price-cost-plus", kind: "tip", title: "Price from your full cost, not from your competitor",
    body: "Add up materials, packaging, labor (including your own time), rent, utilities, delivery and platform fees per piece. Your price should cover all of that plus a margin. Competitor prices tell you what the market accepts, not what you need.",
    tryThis: "Recompute the cost of your best-selling item with today's supplier prices.", source: "FLAME PH business calculators", sourceUrl: "https://www.flameph.org/business-calculators" },
  { id: "cash-cycle", kind: "tip", title: "Watch your cash cycle",
    body: "Profit on paper is not cash in the bank. Track how many days pass from paying your supplier to collecting from your customer. Shorter is safer: ask for deposits on big orders and agree payment terms before you deliver.",
    source: "Common small-business finance practice" },
  { id: "follow-up", kind: "tip", title: "Answer inquiries within the hour",
    body: "Buyers often message several sellers at once, and the first clear reply with price, availability and delivery usually wins the order. Save ready-made replies for your common questions.",
    tryThis: "Write three saved replies: price list, delivery areas, how to order.", source: "FLAME PH Messages and Leads" },
  { id: "repeat-buyers", kind: "tip", title: "Your next sale is easiest from a past buyer",
    body: "Keep a simple list of customers who bought, what they bought and when. A friendly message when it is time to reorder often sells more than an ad to strangers.",
    source: "Customer relationship basics" },
  { id: "photos", kind: "tip", title: "Good photos sell before words do",
    body: "Use daylight near a window, a plain background, and show the product in use and its size next to a hand or common object. One clear photo beats five blurry ones.",
    tryThis: "Retake the main photo of your best seller in daylight.", source: "Online selling basics" },
  { id: "one-number", kind: "tip", title: "Track one number every week",
    body: "Pick the number that best shows your business is healthy, such as weekly sales, repeat customers or orders delivered on time, and write it down every week. What you measure, you can improve.",
    source: "Management practice" },
  { id: "group-buy", kind: "tip", title: "Buy together to reach the supplier's minimum",
    body: "Many suppliers give better prices only at a minimum order quantity (MOQ). Joining other members in one group order can unlock that price without overstocking.",
    source: "FLAME PH Group Order", sourceUrl: "https://www.flameph.org/deals" },

  // Trivia
  { id: "jollibee-start", kind: "trivia", title: "How Jollibee began", question: "Before it sold Chickenjoy, what kind of shop was the first Jollibee store?",
    body: "An ice cream parlor. Tony Tan Caktiong and his family opened it in Cubao in 1975, added hot meals when customers asked for them, and became Jollibee in 1978.",
    source: "Jollibee Foods Corporation, company history", sourceUrl: "https://www.jollibeefoods.com/" },
  { id: "nike-name", kind: "trivia", title: "Nike's first name", question: "What was Nike called when Phil Knight and Bill Bowerman started it in 1964?",
    body: "Blue Ribbon Sports. It began by reselling running shoes from Japan out of a car trunk, and launched its own Nike brand in 1971.",
    source: "Nike, Inc. company history", sourceUrl: "https://about.nike.com/" },
  { id: "ikea-age", kind: "trivia", title: "A teenage founder", question: "How old was Ingvar Kamprad when he founded IKEA in 1943?",
    body: "17. He started by selling small items like pens and wallets by mail before moving into furniture.",
    source: "IKEA, company history", sourceUrl: "https://www.ikea.com/" },
  { id: "kodak-digital", kind: "trivia", title: "Who invented the digital camera?", question: "Which company's engineer built the first digital camera in 1975?",
    body: "Kodak's. Engineer Steven Sasson built it, but the company kept betting on film. It filed for bankruptcy protection in 2012.",
    tryThis: "Ask yourself: what new way of doing my business would hurt my current way, and should I try it anyway?", source: "Widely reported business history" },
  { id: "msme-share", kind: "trivia", title: "How many PH businesses are MSMEs?", question: "Out of every 100 businesses in the Philippines, about how many are micro, small or medium?",
    body: "About 99 to 100. DTI's MSME statistics show MSMEs make up roughly 99.6% of all business establishments, and most of them are micro enterprises.",
    source: "DTI MSME statistics", sourceUrl: "https://www.dti.gov.ph/dti-knowledge-hub/dti-statistics/" },
  { id: "starbucks-first", kind: "trivia", title: "Starbucks before lattes", question: "What did the first Starbucks store in Seattle (1971) mainly sell?",
    body: "Coffee beans, tea and spices to brew at home. Serving espresso drinks in a café came later, after Howard Schultz was inspired by Italian coffee bars.",
    source: "Starbucks, company history", sourceUrl: "https://stories.starbucks.com/" },

  // Lessons from global brands
  { id: "toyota-5-whys", kind: "lesson", title: "Toyota: ask \"why\" five times",
    body: "When something goes wrong, Toyota's production system asks \"why?\" again and again until it reaches the root cause, instead of fixing only the symptom. Late delivery? Why? The rider was late. Why? Orders were packed late. Why? ... and so on.",
    tryThis: "Take your last customer complaint and ask why five times.", source: "Toyota Production System (Taiichi Ohno)", sourceUrl: "https://global.toyota/en/company/vision-and-philosophy/production-system/" },
  { id: "toyota-kaizen", kind: "lesson", title: "Toyota: small improvements every day (kaizen)",
    body: "Instead of waiting for one big change, everyone looks for small, cheap improvements in their own work every day. Over a year, many small fixes add up to a much better business.",
    tryThis: "Ask each staff member for one small improvement this week.", source: "Toyota Production System", sourceUrl: "https://global.toyota/en/company/vision-and-philosophy/production-system/" },
  { id: "amazon-customer", kind: "lesson", title: "Amazon: start from the customer and work backwards",
    body: "Amazon teams write what the customer will get, often as a short press release, before they build anything. If the benefit isn't clear on paper, they rethink the idea.",
    tryThis: "Before your next new product, write one paragraph on why a buyer would want it.", source: "Amazon shareholder letters", sourceUrl: "https://www.aboutamazon.com/" },
  { id: "apple-focus", kind: "lesson", title: "Apple: fewer products, done well",
    body: "When Steve Jobs returned in 1997, Apple cut a long, confusing product list down to a few lines: consumer and pro, desktop and portable. Focus helped bring the company back from heavy losses.",
    tryThis: "List your products by profit. Could you drop the bottom few?", source: "Widely reported business history" },
  { id: "lego-core", kind: "lesson", title: "LEGO: come back to what customers love",
    body: "In the early 2000s LEGO expanded into too many side businesses and nearly ran out of money. It recovered by cutting back and refocusing on the bricks and play experiences its fans valued most.",
    source: "Widely reported business history", sourceUrl: "https://www.lego.com/aboutus" },
  { id: "netflix-change", kind: "lesson", title: "Netflix: change before you are forced to",
    body: "Netflix started by mailing DVDs, then moved to streaming while the DVD business was still profitable. Meanwhile Blockbuster, the video rental giant, filed for bankruptcy in 2010.",
    tryThis: "Ask what your customers will want to buy differently in three years.", source: "Widely reported business history" },
  { id: "mcd-system", kind: "lesson", title: "McDonald's: a system anyone can follow",
    body: "In 1948 the McDonald brothers cut their menu and set up a kitchen like an assembly line, the \"Speedee Service System\", so food came out fast and the same every time. Clear, written steps make quality repeatable.",
    tryThis: "Write the steps for your most common task so a new staff member can follow them.", source: "Widely reported business history" },
  { id: "ritz-empower", kind: "lesson", title: "Ritz-Carlton: let staff fix problems on the spot",
    body: "Ritz-Carlton is known for letting each employee spend up to a set amount (reported at US$2,000) to solve a guest's problem without asking a manager. Quick fixes keep customers loyal.",
    tryThis: "Decide what your staff may do on their own to make an unhappy customer happy.", source: "Ritz-Carlton Leadership Center", sourceUrl: "https://ritzcarltonleadershipcenter.com/" },
  { id: "coke-new", kind: "lesson", title: "Coca-Cola: don't ignore what loyal buyers feel",
    body: "In 1985 Coca-Cola replaced its formula with \"New Coke\" after taste tests. Loyal customers protested, and the original came back as Coca-Cola Classic within about three months. Tests matter, but so does attachment to a brand.",
    source: "The Coca-Cola Company, company history", sourceUrl: "https://www.coca-colacompany.com/" },
  { id: "southwest-simple", kind: "lesson", title: "Southwest Airlines: keep operations simple",
    body: "Southwest built its low fares partly on flying one type of plane, the Boeing 737, which made training, spare parts and maintenance simpler and cheaper.",
    tryThis: "Where could you use fewer kinds of packaging, suppliers or tools?", source: "Widely reported business history" },
  { id: "costco-trust", kind: "lesson", title: "Costco: earn trust with fair prices",
    body: "Costco is widely reported to keep markups low on most items and to earn much of its profit from membership fees. Members come back because they trust the price is fair.",
    source: "Widely reported business practice" },

  // Best practices
  { id: "pareto", kind: "practice", title: "The 80/20 rule",
    body: "Often a small share of your products or customers brings most of your sales. Find your top 20% and give them your best service, stock and attention.",
    tryThis: "Rank last month's sales by product. Which few made most of the money?", source: "Pareto principle, a common management rule" },
  { id: "written-agreement", kind: "practice", title: "Put big orders in writing",
    body: "For any big order, agree in writing on item, quantity, price, delivery date, who pays delivery, and what happens if something is late or wrong. A chat message that both sides confirm is better than nothing.",
    source: "Good business practice" },
  { id: "inventory-fifo", kind: "practice", title: "First in, first out",
    body: "Sell older stock before newer stock (FIFO), especially for food and items that expire. Label each batch with the date it arrived.",
    source: "Inventory management practice" },
  { id: "feedback-loop", kind: "practice", title: "Ask every customer one question",
    body: "After each sale, ask: \"What's one thing we could do better?\" Write the answers down. Patterns in the answers show what to fix first.",
    source: "Customer feedback practice" },
  { id: "emergency-fund", kind: "practice", title: "Build a 3-month buffer",
    body: "Aim to keep enough cash to cover about three months of fixed costs (rent, salaries, utilities). It helps you survive slow months, typhoons and late payments.",
    source: "Small-business finance practice" },
  { id: "digital-records", kind: "practice", title: "Record every sale",
    body: "A simple point-of-sale app or even a spreadsheet shows your best sellers, slow movers and busiest hours. Decisions based on records beat decisions based on feel.",
    source: "FLAME POS", sourceUrl: "https://www.flameph.org/pos" },

  // PH business rules (general information; check the agency for your case)
  { id: "bn-5yrs", kind: "ph", title: "Your DTI business name lasts 5 years",
    body: "A business name registered with DTI is valid for five years. Mark the expiry date and renew on time through the DTI Business Name Registration System.",
    source: "DTI Business Name Registration System", sourceUrl: "https://bnrs.dti.gov.ph/" },
  { id: "bmbe", kind: "ph", title: "BMBE: income tax exemption for micro businesses",
    body: "Under the Barangay Micro Business Enterprises (BMBE) Act, RA 9178, a micro business with total assets of up to PHP 3 million (not counting land) can register as a BMBE and be exempt from income tax on its BMBE operations. Ask your Negosyo Center.",
    source: "Republic Act 9178 (BMBE Act); DTI Negosyo Centers", sourceUrl: "https://www.dti.gov.ph/" },
  { id: "eopt", kind: "ph", title: "File and pay taxes anywhere",
    body: "The Ease of Paying Taxes Act (RA 11976, 2024) lets taxpayers file returns and pay taxes electronically or manually at any authorized bank or BIR office, not only where the business is registered.",
    source: "Republic Act 11976; Bureau of Internal Revenue", sourceUrl: "https://www.bir.gov.ph/" },
  { id: "negosyo-center", kind: "ph", title: "Free help at Negosyo Centers",
    body: "DTI Negosyo Centers, set up under the Go Negosyo Act (RA 10644), offer free help with business name registration, counselling, training and access to financing programs.",
    source: "Republic Act 10644; DTI", sourceUrl: "https://www.dti.gov.ph/" },
  { id: "consumer-act", kind: "ph", title: "Show your prices clearly",
    body: "The Consumer Act of the Philippines (RA 7394) requires that products for sale show their price. Clear price tags also build trust and speed up selling.",
    source: "Republic Act 7394; DTI", sourceUrl: "https://www.dti.gov.ph/" },
  { id: "data-privacy", kind: "ph", title: "Protect your customers' personal data",
    body: "The Data Privacy Act (RA 10173) covers the names, numbers and addresses you collect. Collect only what you need, keep it safe, and don't share it without permission.",
    source: "National Privacy Commission", sourceUrl: "https://privacy.gov.ph/" },
];

/** The card to start on today (Manila date), so Home shows something new each day. */
export function tipOfTheDay(now = Date.now(), list = BIZ_TIPS): number {
  const day = Math.floor((now + 8 * 3600000) / 86400000);
  return ((day * 7) % list.length + list.length) % list.length;
}
