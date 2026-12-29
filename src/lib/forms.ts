// Every public form is defined here. The API validates submissions against these definitions.
import { CHAPTER_BUILDER_AGREEMENT } from "@/lib/policy";
import { LICENSE_ANSWERS, PARTNER_TITLES, PART_TIME_ANSWER, SIGNED_ANSWER } from "@/lib/real-estate-roles";

export type Field = {
  name: string;
  label: string;
  /** "multi" = a group of tick boxes; the API stores the ticked options joined with "; ". */
  type?: "text" | "email" | "tel" | "textarea" | "select" | "url" | "number" | "date" | "checkbox" | "multi";
  required?: boolean;
  options?: string[];
  placeholder?: string;
  help?: string;
  /** Checkbox only: a page the label links to, e.g. the agreement being accepted. */
  link?: { href: string; text: string };
  /** Checkbox only: ticking it accepts this version of an agreement. The API stores `<name>_version` and `<name>_at`. */
  agreementVersion?: string;
  /** Show (and require) this field only when another field has this value, e.g. a checkbox ticked ("yes"). */
  showIf?: { field: string; equals: string | string[] };
  /** Needed only when another field has this value. */
  requiredIf?: { field: string; equals: string | string[] };
  /** An amount in pesos. Commas and the peso sign are fine; the API keeps the plain number. */
  money?: boolean;
  /** A PRC license or accreditation number. */
  prcNumber?: boolean;
  /** A Mapiles agent code: a pasted mapiles.ai affiliate link or its number. The API keeps the number only. */
  agentCode?: boolean;
  /** Not needed to send the form: shown inside "Add more details", closed at first. Keep these fields next to each other. */
  more?: boolean;
  /** Sits beside the next `half` field on tablets and computers. */
  half?: boolean;
  /** Starts a new numbered group ("Step 1 of 5 · About you") on long forms. Fields after it belong to it. */
  section?: string;
};

export type FormDef = {
  type: string;
  /** Save under another form's type, so it uses that type's list, reference number and status (e.g. all property requests). */
  saveAs?: string;
  /** Saved as `request_kind`, to tell apart forms that share a type through `saveAs`. */
  kind?: string;
  title: string;
  intro?: string;
  fields: Field[];
  partnership?: boolean; // CC the partnerships email
  notificationAudience?: "general" | "real-estate";
  submitLabel?: string;
  success: string;
  /** Only signed-in members can send it. The page shows sign up / log in instead, and the API refuses visitors. */
  membersOnly?: boolean;
  /** Label fields that are not required as "(optional)". Used on long forms so people know what they can skip. */
  markOptional?: boolean;
  /** The heading of the closed "Add more details" group. */
  moreLabel?: string;
  /** Private answers (income, birth date): sent to their own route, and never kept on the phone while typing. */
  endpoint?: string;
};

/** The value separator for "multi" fields. Options must not contain it. */
export const MULTI_SEPARATOR = "; ";

const name: Field = { name: "name", label: "Full name", required: true };
const email: Field = { name: "email", label: "Email", type: "email", required: true };
const mobile: Field = { name: "mobile", label: "Mobile number", type: "tel", placeholder: "09XX XXX XXXX" };
const city: Field = { name: "city", label: "City / Municipality", required: true };
const province: Field = { name: "province", label: "Province", required: true };
export const PROPERTY_TYPES = ["Commercial space", "Commercial lot", "Office", "Warehouse", "Commissary", "Production facility", "Raw land", "Residential property", "Agricultural property", "Investment property", "Micro-fulfillment location", "Other"];
const propertyForwarding: Field = { name: "partner_forwarding_consent", label: "I agree that FLAME PH may forward this to its real estate partner, Mapiles Realty Corporate H, for assistance.", type: "checkbox", required: true };
/** The four roles on the Corporate H application form (owner's form, 8 Nov 2025). */
export const APPLY_ROLES = ["Marketing Associate", "Affiliate or Referral Partner", "Area Team Leader or Supervisor (at least 10 agents)", "Sales Manager (at least 20 agents)"];
const signed = { field: "participation", equals: SIGNED_ANSWER };
const MAYBE_LATER = "Referral partner now, maybe a career later", NOT_SURE = "Not sure yet";
const licensed = { field: "own_license", equals: [LICENSE_ANSWERS.broker, LICENSE_ANSWERS.salesperson] };
/** The rest of that form. None of it is needed to send, so it stays closed at first. */
const applicantMore: Field[] = [
  { name: "address", label: "Home address", placeholder: "House no., street, barangay", more: true },
  { name: "branch", label: "Corporate H branch, if you know it", more: true },
  { name: "facebook_url", label: "Facebook profile link", type: "url", placeholder: "https://facebook.com/", more: true },
  { name: "start_date", label: "Date you can start", type: "date", more: true },
  { name: "education", label: "Education", type: "textarea", placeholder: "School, course, year completed. One per line.", more: true },
  { name: "work_experience", label: "Work experience", type: "textarea", placeholder: "Company, job title, what you did, how long. One per line.", more: true },
  { name: "skills_training", label: "Skills and training", type: "textarea", placeholder: "Skill or training, level, year, institute. One per line.", more: true },
  { name: "resume_url", label: "Link to your resume or CV", type: "url", placeholder: "https://", help: "A Google Drive link is fine. Please do not send IDs here. Our team will ask for them in person.", more: true },
];
const adult: Field = { name: "age_ok", label: "I am at least 18 years old.", type: "checkbox", required: true };
const org: Field = { name: "organization", label: "Organization / Business (if any)" };
const message = (label = "Message", required = true): Field => ({ name: "message", label, type: "textarea", required });

/** Required on the Chapter Builder and Meetup Venue forms: accepting the NDA and non-compete agreement (owner, 22 Nov 2026). */
const NDA_FIELD: Field = {
  name: "nda_accepted", type: "checkbox", required: true, agreementVersion: CHAPTER_BUILDER_AGREEMENT.version,
  label: `I have read and accept the ${CHAPTER_BUILDER_AGREEMENT.title} (version ${CHAPTER_BUILDER_AGREEMENT.version}).`,
  link: { href: CHAPTER_BUILDER_AGREEMENT.href, text: "Read the agreement" },
};

const STAGES = ["Discover (may idea pa lang)", "Start (bagong negosyo)", "Build", "Grow", "Scale"];
const AWARD_CATEGORIES = ["Resilience", "Innovation", "Job generation", "Women-led", "Youth-led"];
/** The FLAME PH Annual Awards for MSMEs and Partners. The home page Quick look links to each with ?award=. */
export const AWARD_TYPES = ["MSME Awardee", "LGU Partner Awardee for NCR", "LGU Partner Awardee for North Luzon", "LGU Partner Awardee for Central Luzon", "LGU Partner Awardee for South Luzon", "LGU Partner Awardee for Visayas", "LGU Partner Awardee for Mindanao", "Brand Partner Awardee", "Resource Speaker Awardee", "FLAME PH Mentor Awardee", "International Organization Partner Awardee"];

/** Skills for the Build Your Portfolio (professional services) form. Keep the wording short; no ";" in options. */
const PRO_SKILLS = ["Bookkeeping", "Accounting and tax", "Business registration and permits", "Legal guidance", "Social media management", "Digital marketing and ads", "Graphic design", "Photography and video", "Copywriting and translation", "Web and app development", "E-commerce and online selling", "IT support", "Pricing and costing", "Operations and inventory", "Human resources", "Customer service", "Sales", "Training and tutoring", "Logistics and delivery", "Sustainability", "Other"];
const PRO_INDUSTRIES = ["Food and beverage", "Retail and sari-sari stores", "E-commerce and online selling", "Agriculture and agribusiness", "Manufacturing and crafts", "Services (salon, repair, laundry)", "Tourism and hospitality", "Logistics and delivery", "Real estate", "Construction and trades", "Health and wellness", "Education and tutoring", "Creative and media", "Tech and IT", "Finance and accounting", "Legal and compliance (DTI, BIR, permits)", "Human resources", "Marketing and sales", "Customer service", "Operations", "Sustainability"];

export const FORMS: Record<string, FormDef> = {
  contact: {
    type: "contact", title: "Send us a message",
    fields: [name, email, mobile, { name: "subject", label: "Subject", required: true }, message()],
    success: "Salamat! We received your message and will reply by email.",
  },
  mentor: {
    type: "mentor", title: "Apply as a volunteer mentor",
    fields: [name, email, mobile, city, province,
      { name: "expertise", label: "Areas you can mentor in", type: "textarea", required: true, placeholder: "e.g. food costing, online selling, bookkeeping" },
      { name: "experience", label: "Your business or professional experience", type: "textarea", required: true },
      { name: "hours", label: "Hours you can give per month", type: "select", options: ["1–2", "3–5", "6–10", "More than 10"], required: true },
      { name: "profile_url", label: "LinkedIn or Facebook profile", type: "url" },
      { name: "consent_list", label: "If approved, I agree to be listed publicly as a FLAME PH mentor.", type: "checkbox" }],
    success: "Salamat sa malasakit! Our team will review your application and contact you.",
  },
  partner: {
    type: "partner", title: "Partner with FLAME PH", partnership: true,
    fields: [name, email, mobile, { name: "organization", label: "Organization", required: true }, { name: "position", label: "Your position" },
      { name: "partnership_type", label: "Type of partnership", type: "select", required: true, options: ["Government agency / LGU", "Academe", "Corporate / CSR", "Financial institution", "NGO / Foundation", "Media", "Technology", "Other"] },
      message("What would you like to do together?")],
    success: "Thank you. Our partnerships team will reach out. Partners are listed publicly only after a signed agreement.",
  },
  "sponsor-event": {
    type: "sponsor-event", title: "Sponsor an event", partnership: true,
    fields: [name, email, mobile, org,
      { name: "sponsorship", label: "What would you like to sponsor?", type: "select", required: true, options: ["In-kind goods", "Venue", "Food", "Prizes / giveaways", "Speakers", "Other"] },
      { name: "location", label: "Preferred city or province" }, message("Details")],
    success: "Salamat! We'll contact you about upcoming events that fit your sponsorship.",
  },
  "sponsor-community": {
    type: "sponsor-community", title: "Sponsor a community", partnership: true,
    fields: [name, email, mobile, org,
      { name: "community", label: "Barangay, municipality or chapter you want to support", required: true },
      { name: "support", label: "How would you like to help?", type: "textarea", required: true }],
    success: "Salamat! Our team will get in touch to plan the program with you.",
  },
  nominate: {
    type: "nominate", title: "Nominate an awardee",
    fields: [{ name: "award", label: "Award you are nominating for", type: "select", options: AWARD_TYPES, required: true, help: "Choose MSME Awardee for a business. The other awards are for partners: LGUs, brands, speakers, mentors and international organizations." },
      { name: "nominee_name", label: "Nominee name (owner, person or head of office)", required: true },
      { name: "nominee_business", label: "Business, LGU or organization name", required: true, help: "Example: Aling Rosa's Kakanin, Municipality of Bacolor, ABC Foods Inc." },
      { name: "nominee_city", label: "City / Province (or country)", required: true },
      { name: "category", label: "MSME award category (MSME nominations only)", type: "select", options: AWARD_CATEGORIES, help: "Skip this for partner awards." },
      { name: "story", label: "Why should this nominee be recognized?", type: "textarea", required: true, help: "Tell their story: what they did, who they helped, and results you know of." },
      { name: "nominee_contact", label: "Nominee's email or mobile", required: true },
      { ...name, label: "Your name" }, { ...email, label: "Your email" },
      { name: "nominee_consent", label: "The nominee knows about and agrees to this nomination.", type: "checkbox", required: true }],
    success: "Salamat sa nomination! We'll review it once the awards cycle opens.",
  },
  "poverty-alleviation": {
    type: "poverty-alleviation", title: "Support Sugpuin ang Kahirapan",
    fields: [name, email, mobile, org,
      { name: "help_type", label: "How would you like to help?", type: "select", required: true, options: ["Give time (volunteer)", "Share skills (training, mentoring)", "In-kind donation", "Fund a program (we will contact you)"] },
      message("Tell us more")],
    success: "Maraming salamat! We'll reply with the next steps.",
  },
  affiliate: {
    type: "affiliate", title: "Affiliate marketer interest",
    fields: [name, email, mobile, city, { name: "channels", label: "Where do you promote? (Facebook, TikTok, etc.)", required: true }, { name: "audience", label: "Approximate audience size, if known" }],
    success: "Salamat! We'll let you know when the affiliate program opens.",
  },
  "chapter-leader": {
    type: "chapter-leader", title: "Apply to be a chapter leader",
    fields: [name, email, { ...mobile, help: "So our team can call or text you. We never share it publicly." },
      { ...city, help: "The city or town where you want to start or help build a chapter." }, province,
      { name: "business", label: "Your business or work", required: true, help: "What you do now, for example: bakery owner, accountant, barangay officer, student leader." },
      { name: "why", label: "Why do you want to lead a FLAME PH chapter here?", type: "textarea", required: true, help: "In a few sentences: what local MSMEs need, and how you want to help." },
      { name: "network", label: "Who in your community could join you? (MSMEs, groups, barangay)", type: "textarea", help: "Optional. Groups or people you can invite, like a market vendors' association, a cooperative or a school." }],
    success: "Salamat! Our team will contact you to talk about starting a chapter.",
  },
  // Chapter Builder form on /get-involved/chapter-builder#builder: members only, with the NDA and non-compete agreement.
  "chapter-builder": {
    type: "chapter-builder", title: "Volunteer as Chapter Builder in Your City/Town", membersOnly: true,
    fields: [name, email, { ...mobile, help: "So our team can call or text you. We never share it publicly." },
      { name: "outside_ph", label: "I live outside the Philippines and want to build a chapter abroad.", type: "checkbox" },
      { name: "country", label: "Country", required: true, showIf: { field: "outside_ph", equals: "yes" }, help: "The country where you want to build a chapter, for example: United Arab Emirates, Japan, Canada." },
      { ...city, help: "The city or town where you want to start or help build a chapter. If you are abroad, write the city in your country." },
      { ...province, label: "Province (or state or region if abroad)" },
      { name: "business", label: "Your business or work", required: true, help: "What you do now, for example: bakery owner, accountant, barangay officer, student leader." },
      { name: "organizations", label: "Organizations you are part of now: your position and what you accomplished there", type: "textarea", required: true,
        help: "List each organization, your position, and one or two things you achieved. Example: Rotary Club of San Fernando, Secretary, organized 3 livelihood seminars. Write \"None\" if you are not part of any." },
      { name: "holds_position", label: "Do you hold an officer or leadership position in another organization right now?", type: "select", required: true, options: ["Yes", "No"] },
      { name: "manage_time", label: "How will you manage building a FLAME PH chapter alongside that position?", type: "textarea", required: true, showIf: { field: "holds_position", equals: "Yes" },
        help: "Tell us how you will make time: for example, a co-builder who helps you, a set meetup schedule, or the hours you can give each month." },
      { name: "charity", label: "Charity work and missions you have done to help other people", type: "textarea", required: true,
        help: "For example: feeding programs, relief operations, medical or dental missions, scholarships, tree planting. Write when and what you did. Write \"None yet\" if you have not had the chance." },
      { name: "why", label: "Why do you want to build a FLAME PH chapter here?", type: "textarea", required: true, help: "In a few sentences: what local MSMEs need, and how you want to help." },
      { name: "network", label: "Who in your community could join you? (MSMEs, groups, barangay)", type: "textarea", help: "Optional. Groups or people you can invite, like a market vendors' association, a cooperative or a school." },
      NDA_FIELD],
    success: "Salamat! Our team will contact you to talk about building a chapter in your area.",
  },
  "resource-speaker": {
    type: "resource-speaker", title: "Volunteer as a resource speaker",
    fields: [name, email, mobile, city, { name: "topics", label: "Topics you can talk about", type: "textarea", required: true },
      { name: "credentials", label: "Your background in these topics", type: "textarea", required: true },
      { name: "video_url", label: "Link to a sample talk or video", type: "url" },
      { name: "format", label: "Preferred format", type: "select", options: ["In person", "Online", "Either"] }],
    success: "Salamat! We'll reach out when an event matches your topics.",
  },
  "professional-services": {
    type: "professional-services", title: "Volunteer your professional services",
    intro: "About 10 minutes. Only fields marked * are required. Your answers are saved on this phone while you type, so you can finish later.",
    submitLabel: "Send my volunteer profile",
    markOptional: true,
    fields: [
      { ...name, section: "About you" }, email, mobile, city,
      { name: "province", label: "Province" },
      { name: "profession", label: "Profession or job title", required: true, placeholder: "e.g. Bookkeeper, Graphic designer, CPA, Web developer" },
      { name: "years_experience", label: "Years of experience in this field", type: "select", required: true, options: ["Less than 1 year", "1–2 years", "3–5 years", "6–10 years", "More than 10 years"] },
      { name: "education", label: "Highest education completed", type: "select", options: ["High school", "Senior high school", "Vocational / TESDA", "College undergraduate", "College graduate", "Master's degree or higher"] },

      { name: "service", label: "Primary skill you can offer", type: "select", required: true, section: "Your skills",
        options: PRO_SKILLS, help: "The one thing you do best." },
      { name: "secondary_skills", label: "Other skills you can offer", type: "multi", options: PRO_SKILLS, help: "Tick any that apply." },
      { name: "industries", label: "MSME industries you have served or know well", type: "multi", options: PRO_INDUSTRIES },
      { name: "tools", label: "Tools and software you use well", placeholder: "e.g. Excel, Canva, QuickBooks, WordPress, Meta Business Suite" },
      { name: "languages", label: "Languages you can work in", type: "multi", options: ["English", "Filipino", "Bisaya / Cebuano", "Ilocano", "Hiligaynon", "Kapampangan", "Bikolano", "Waray", "Pangasinense", "Other"] },

      { name: "value_pitch", label: "What value can you deliver in your first 2–4 weeks?", type: "textarea", required: true, section: "Proof of your work",
        help: "Two or three sentences. Example: I can set up a simple sales and expense sheet, teach the owner to use it daily, and give a 1-page monthly summary." },
      { name: "experience", label: "Experience and credentials", type: "textarea", required: true, help: "Where you have worked or what you have done, most recent first." },
      { name: "portfolio_links", label: "Sample work or portfolio links", type: "textarea", help: "One link per line: Google Drive, Behance, GitHub, website or LinkedIn. Make sure anyone with the link can open it." },
      { name: "certifications", label: "Certifications or licenses", placeholder: "e.g. PRC license (CPA), TESDA NC II Bookkeeping, Google Ads certificate", help: "List the license or certificate name. Do not type license numbers here; we will ask if needed." },

      { name: "hours", label: "Hours you can give per week", type: "select", required: true, section: "Availability",
        options: ["1–2 hours", "3–5 hours", "6–10 hours", "More than 10 hours"] },
      { name: "days", label: "Days you are usually available", type: "multi", options: ["Weekdays", "Weekday evenings", "Saturdays", "Sundays"] },
      { name: "start_date", label: "Earliest start date", type: "date" },
      { name: "work_setup", label: "How do you prefer to work?", type: "select", required: true, options: ["Remote / online", "On-site (in person)", "Hybrid", "Any"] },
      { name: "engagement_length", label: "Preferred length of one engagement", type: "select", options: ["One-time task (1 week or less)", "2–4 weeks", "1–3 months", "Ongoing, a few hours a month"] },

      { name: "hoped_gain", label: "What do you hope to gain?", type: "multi", section: "Goals and agreements",
        options: ["Portfolio pieces", "A testimonial", "Referrals", "Possible paid follow-on work", "Experience in a new industry", "Helping my community"] },
      { name: "references", label: "References", type: "textarea", help: "Optional. Name, relationship and email or mobile of 1–2 people who can vouch for your work. List only people who agreed to be contacted." },
      { name: "references_consent", label: "The people I listed as references agreed to be contacted by FLAME PH.", type: "checkbox" },
      { name: "conduct_accepted", type: "checkbox", required: true,
        label: "I will follow the FLAME PH code of conduct: be respectful and honest, deliver what I agree to, and never ask an MSME to pay for volunteer work." },
      { name: "confidentiality_accepted", type: "checkbox", required: true,
        label: "I will keep the MSME's business information, records and customer data confidential and use them only for the agreed work." },
    ],
    success: "Salamat! Our team will review your volunteer profile and match you with MSMEs who need your help. Matching depends on MSME needs in your area and skills.",
  },
  "workshop-request": {
    type: "workshop-request", title: "Request a free workshop for your LGU or barangay", partnership: true,
    fields: [name, email, { ...mobile, help: "Our workshop team will call or text you to plan the date and program." },
      { name: "organization", label: "LGU, barangay, school or group", required: true, help: "Example: Municipality of Bacolor, Barangay San Isidro, DTI Pampanga, ABC Multipurpose Cooperative." },
      { name: "org_type", label: "What kind of organization is it?", type: "select", options: ["City or municipal LGU", "Barangay", "Provincial LGU", "National government agency (NGA)", "NGO or foundation", "School or university", "Cooperative or association", "Church or community group", "Company (CSR)", "Other"], help: "Pick the closest one." },
      { name: "position", label: "Your position", help: "Example: PESO manager, barangay captain, cooperative chair, teacher." },
      city, province,
      { name: "topic", label: "Topics you need", type: "textarea", required: true, help: "Example: starting a small business, pricing and costing, online selling, using AI tools, bookkeeping." },
      { name: "participants", label: "Expected number of participants", type: "number", help: "A rough number is fine." },
      { name: "audience", label: "Who will attend?", type: "select", options: ["Aspiring entrepreneurs", "Existing MSMEs", "Women or mothers", "Youth or students", "Farmers or fisherfolk", "OFWs and families", "Mixed group"], help: "This helps us choose the right speakers and examples." },
      { name: "venue_ready", label: "Do you have a venue?", type: "select", options: ["Yes, we have a venue with chairs", "Yes, and it has a projector or TV", "Not yet, please help us find one"], help: "Many LGUs use a session hall, gym or barangay hall." },
      { name: "preferred_date", label: "Preferred date", type: "date", help: "Please give at least 3 weeks so we can prepare speakers and materials." }],
    success: "Salamat! We'll contact you to plan the workshop.",
  },
  "event-registration": {
    // Members only since 0045: registering needs a verified account (seats and waitlist). Event cards no longer show
    // this form; they send visitors to sign up and give members a one-press seat (src/components/EventSeat.tsx).
    type: "event-registration", title: "Register for this event", membersOnly: true,
    fields: [name, email, mobile, city, { name: "business", label: "Business name (if any)" }],
    success: "You're registered! We'll email you the details.",
  },
  exhibitor: {
    type: "exhibitor", title: "Exhibitor interest",
    fields: [name, email, mobile, { name: "business", label: "Business name", required: true }, { name: "products", label: "Products you want to exhibit", type: "textarea", required: true }, city],
    success: "Salamat! We'll let you know when exhibitor slots open.",
  },
  "talk-topic": {
    type: "talk-topic", title: "Suggest a topic or be a guest",
    fields: [name, email, { name: "kind", label: "I want to…", type: "select", required: true, options: ["Suggest a topic", "Be a guest"] }, message("Topic or your story")],
    success: "Salamat! We read every suggestion.",
  },
  "merch-inquiry": {
    type: "merch-inquiry", title: "Merch inquiry",
    fields: [name, email, mobile, { name: "items", label: "Items and quantities", type: "textarea", required: true }, city],
    success: "Salamat! We'll reply with availability. No payment is collected on this website.",
  },
  personalized: {
    type: "personalized", title: "Request a personalized product",
    fields: [name, email, mobile, { name: "product", label: "What would you like personalized?", type: "textarea", required: true }, { name: "quantity", label: "Quantity", type: "number" }, { name: "needed_by", label: "Needed by", type: "date" }],
    success: "Salamat! We'll get back to you once this service opens.",
  },
  fulfillment: {
    type: "fulfillment", title: "Apply as a fulfillment partner",
    fields: [name, email, mobile, { name: "business", label: "Business name", required: true }, city, province,
      { name: "capability", label: "What can you produce, pack or deliver?", type: "textarea", required: true },
      { name: "registration", label: "Business registration (DTI/SEC/BMBE), if any" }],
    success: "Salamat! We'll contact you when the program opens.",
  },
  "real-estate-property": {
    type: "real-estate-property",
    title: "New Property Inquiry",
    intro: "A few quick answers and how to reach you. A property specialist will review them before suggesting any option.",
    notificationAudience: "real-estate",
    submitLabel: "Submit Property Requirement",
    fields: [
      { name: "property_type", label: "What kind of property do you need?", type: "select", required: true, options: PROPERTY_TYPES },
      { name: "transaction_type", label: "Do you want to buy or lease?", type: "select", required: true, options: ["Buy", "Lease", "Not sure"] },
      { ...province, half: true }, { ...city, half: true },
      { name: "budget", label: "Budget to buy, or per month to lease", required: true, placeholder: "₱25,000 a month, or ₱3M" },
      { name: "timeline", label: "When do you need it?", type: "select", required: true, options: ["Immediately", "Within 30 days", "1–3 months", "3–6 months", "Researching only"] },
      name, { ...email, half: true }, { ...mobile, required: true, half: true },
      { name: "purpose", label: "How will you use the property?", type: "select", options: ["Start a business", "Operate an existing business", "Business expansion", "Branch location", "Warehouse / distribution", "Manufacturing / production", "Personal residence", "Investment", "Rental income", "Agriculture", "Other"], more: true },
      { name: "preferred_area", label: "Preferred barangay or area", more: true },
      { name: "size_requirement", label: "Approximate floor or lot area", placeholder: "Example: 80 sqm floor area", more: true },
      { name: "financing", label: "Financing preference", type: "select", options: ["Cash", "Bank financing", "Pag-IBIG where applicable", "Developer financing", "Need help understanding options", "Not decided"], more: true },
      { name: "preferred_contact", label: "Preferred contact method", type: "select", options: ["Email", "Phone call", "SMS", "Messenger / Viber"], more: true },
      { name: "additional_details", label: "Other requirements", type: "textarea", placeholder: "Tell us about parking, road access, power, loading area, preferred project, or other needs.", more: true },
      { name: "partner_forwarding_consent", label: "I agree that FLAME PH may forward this property inquiry to its real estate partner, Mapiles Realty Corporate H, for assistance.", type: "checkbox", required: true },
    ],
    success: "Your property requirement was received. FLAME PH or an authorized property specialist will contact you after reviewing the details.",
  },
  "real-estate-seller": {
    type: "real-estate-seller", saveAs: "real-estate-property", kind: "sell",
    title: "Sell or Lease Out a Property",
    intro: "Tell us about the property. A property specialist will review it and contact you before anything is offered to buyers or tenants.",
    notificationAudience: "real-estate", markOptional: true,
    submitLabel: "Send My Property Details",
    fields: [
      { name: "property_type", label: "What kind of property is it?", type: "select", required: true, options: PROPERTY_TYPES },
      { name: "offer_type", label: "What do you want to do?", type: "select", required: true, options: ["Sell", "Lease out", "Either one"] },
      { ...province, half: true }, { ...city, half: true },
      { name: "asking_price", label: "Asking price or monthly rent", required: true, placeholder: "₱3M, ₱25,000 a month, or not sure" },
      { name: "ownership", label: "Whose property is it?", type: "select", required: true, options: ["I am the registered owner", "I co-own it", "I represent the owner with written authority", "Papers are still being settled"] },
      name, { ...email, half: true }, { ...mobile, required: true, half: true },
      { name: "property_size", label: "Floor or lot area", placeholder: "Example: 80 sqm floor area", more: true },
      { name: "photos_url", label: "Link to photos", type: "url", placeholder: "https://", help: "A Facebook album or Google Drive link is fine. Please do not send land titles or IDs here.", more: true },
      { name: "preferred_contact", label: "Preferred contact method", type: "select", options: ["Email", "Phone call", "SMS", "Messenger / Viber"], more: true },
      { name: "additional_details", label: "Other details", type: "textarea", placeholder: "Road access, parking, current use, or anything a buyer or tenant should know.", more: true },
      { name: "owner_authority", label: "I own this property or the owner allows me to offer it, and what I wrote is true as far as I know.", type: "checkbox", required: true },
      propertyForwarding,
    ],
    success: "Your property details were received. FLAME PH or an authorized property specialist will contact you after reviewing them. Nothing is published yet.",
  },
  "real-estate-seller-referral": {
    type: "real-estate-seller-referral", saveAs: "real-estate-property", kind: "refer_seller",
    title: "Refer a Property Owner",
    intro: "Introduce someone who wants to sell or lease out a property. Ask for their permission first, because a specialist will contact them.",
    notificationAudience: "real-estate", markOptional: true,
    submitLabel: "Send This Referral",
    fields: [
      { name: "owner_name", label: "Owner's name", required: true },
      { name: "owner_mobile", label: "Owner's mobile number", type: "tel", required: true, placeholder: "09XX XXX XXXX" },
      { name: "property_type", label: "What kind of property is it?", type: "select", required: true, options: PROPERTY_TYPES },
      { name: "offer_type", label: "What does the owner want to do?", type: "select", required: true, options: ["Sell", "Lease out", "Not sure"] },
      province, city,
      { name: "additional_details", label: "Other details", type: "textarea", placeholder: "Best time to call the owner, or anything helpful about the property." },
      { ...name, label: "Your full name" }, { ...email, label: "Your email" }, { ...mobile, label: "Your mobile number", required: true },
      { name: "owner_permission", label: "The owner agreed that I may share their name and number with FLAME PH and Mapiles Realty Corporate H, and that a specialist may contact them.", type: "checkbox", required: true },
      { name: "referral_terms", label: "I understand that this referral does not make me a broker or salesperson and does not promise any payment.", type: "checkbox", required: true },
      propertyForwarding,
    ],
    success: "Your referral was received. A property specialist will contact the owner after reviewing it.",
  },
  "real-estate-question": {
    type: "real-estate-question", saveAs: "real-estate-property", kind: "find",
    title: "Your Question About This Property",
    intro: "Write what you want to know and how to reach you. No account needed.",
    notificationAudience: "real-estate",
    submitLabel: "Send My Question",
    fields: [
      { name: "question", label: "Your question", type: "textarea", required: true, placeholder: "Example: Is this still available? Can I visit on Saturday?" },
      name, { ...email, half: true }, { ...mobile, required: true, half: true },
      { name: "preferred_contact", label: "How should we answer you?", type: "select", required: true, options: ["Email", "Phone call", "SMS", "Messenger / Viber"] },
      { ...propertyForwarding, label: "I agree that FLAME PH may share my name, contact details and question with the person who posted or shared this property and with Mapiles Realty Corporate H, so they can answer me." },
    ],
    success: "Your question was sent. The person who handles this property will answer you.",
  },
  "real-estate-referral-partner": {
    type: "real-estate-referral-partner", membersOnly: true, markOptional: true,
    title: "Real Estate Partner Sign-Up",
    intro: "One form for everyone who joins real estate on FLAME PH. Your Mapiles agent code is saved from here, so your own links are ready as soon as you are approved.",
    notificationAudience: "real-estate",
    submitLabel: "Send My Sign-Up",
    moreLabel: "Add your background",
    fields: [
      { ...name, section: "About you" }, { ...email, half: true }, { ...mobile, required: true, half: true }, { ...province, half: true }, { ...city, half: true },

      { name: "participation", label: "How do you want to take part?", type: "select", required: true, section: "Your part", options: [PART_TIME_ANSWER, SIGNED_ANSWER, MAYBE_LATER, NOT_SURE] },
      { name: "partner_title", label: "Your position in that agreement", type: "select", required: true, options: PARTNER_TITLES, showIf: signed },
      { name: "partner_team", label: "Your Mapiles team", required: true, placeholder: "Mapiles Realty Corporate H, or your team's name", showIf: signed },
      { name: "mapiles_code", label: "Your Mapiles affiliate link or agent code", required: true, agentCode: true, placeholder: "https://mapiles.ai/?ref=12345678", showIf: signed,
        help: "Your links here will carry the same agent code." },
      { name: "own_license", label: "Do you have your own PRC license?", type: "select", required: true, options: Object.values(LICENSE_ANSWERS), showIf: signed },
      { name: "own_prc_no", label: "Your PRC license or accreditation number", required: true, prcNumber: true, half: true, showIf: licensed },
      { name: "own_prc_until", label: "Valid until", type: "date", required: true, half: true, showIf: licensed },
      { name: "invited_by_code", label: "Mapiles affiliate link or agent code of the person who invited you", requiredIf: { field: "participation", equals: PART_TIME_ANSWER }, agentCode: true, placeholder: "https://mapiles.ai/?ref=12345678", showIf: { field: "participation", equals: [PART_TIME_ANSWER, MAYBE_LATER, NOT_SURE] },
        help: "Ask the Mapiles associate, manager or director who invited you. If you opened their link, it is already filled in." },
      { name: "position_applied", label: "Position you are applying for", type: "select", required: true, options: APPLY_ROLES },

      { name: "source", label: "How did you hear about this?", type: "select", required: true, section: "Your background", options: ["FLAME PH", "Corporate H member", "Facebook", "Mapiles Realty", "Mapiles AI", "MarketplacePH", "Event / seminar", "Friend / family", "Other"] },
      { name: "interest_reason", label: "Why do you want to join?", type: "textarea", required: true },
      { name: "current_work_business", label: "Current work or business", more: true },
      { name: "network_size", label: "About how many people do you know who might need property?", type: "select", options: ["Below 50", "50–199", "200–499", "500–999", "1,000+", "Not sure"], more: true },
      ...applicantMore,
      { name: "referred_by", label: "Name of the person who invited you", more: true },
      adult,
      { name: "referral_terms", label: "I understand that an application or FLAME PH membership does not authorize me to perform regulated real-estate activities or make unauthorized promises.", type: "checkbox", required: true },
      { name: "partner_data_sharing", label: "I authorize FLAME PH to securely forward this application to designated Mapiles Realty Corporate H reviewers.", type: "checkbox", required: true },
    ],
    success: "Your sign-up was received. Our team will review it and tell you about the orientation. Once you are approved, your own links open by themselves in People I referred.",
  },
  "real-estate-career": {
    type: "real-estate-career",
    title: "New Corporate H Professional Application",
    intro: "Choose the professional path that fits your background. Company review is separate from any required accreditation, licensing, appointment, or regulatory process.",
    notificationAudience: "real-estate",
    submitLabel: "Submit Professional Application",
    fields: [
      name, email, { ...mobile, required: true }, province, city,
      { name: "participation_type", label: "Participation type", type: "select", required: true, options: ["Associate / training pathway", "Professional / leadership opportunity"] },
      { name: "position_applied", label: "Position or pathway", type: "select", required: true, options: ["Marketing Associate", "Sales Associate", "Real Estate Salesperson Pathway", "Sales Manager", "Licensed Broker Opportunity"] },
      { name: "source", label: "How did you hear about this?", type: "select", required: true, options: ["FLAME PH", "Corporate H member", "Facebook", "Mapiles Realty", "Mapiles AI", "MarketplacePH", "Event / seminar", "Friend / family", "Other"] },
      { name: "current_work", label: "Current work or business" },
      { name: "real_estate_experience", label: "Relevant sales, leadership, marketing, or real-estate experience", type: "textarea" },
      { name: "salesperson_status", label: "Real Estate Salesperson status", type: "select", required: true, options: ["Not accredited", "Accredited — subject to verification", "Not applicable / not sure"] },
      { name: "broker_status", label: "PRC Real Estate Broker status", type: "select", required: true, options: ["Not licensed", "Licensed — subject to verification", "Not applicable / not sure"] },
      { name: "own_prc_no", label: "Your PRC license number", required: true, prcNumber: true, half: true, showIf: { field: "broker_status", equals: "Licensed — subject to verification" } },
      { name: "own_prc_until", label: "Valid until", type: "date", required: true, half: true, showIf: { field: "broker_status", equals: "Licensed — subject to verification" } },
      { name: "mapiles_code", label: "Your Mapiles affiliate link or agent code, if you already have one", agentCode: true, placeholder: "https://mapiles.ai/?ref=12345678" },
      { name: "professional_goals", label: "What do you want to learn or achieve?", type: "textarea", required: true },
      { name: "application_consent", label: "I consent to the processing of my information for this Corporate H application, screening, communication, and onboarding.", type: "checkbox", required: true },
      { name: "career_data_sharing", label: "I authorize FLAME PH to securely forward this application to authorized Mapiles Realty Corporate H reviewers.", type: "checkbox", required: true },
    ],
    success: "Your professional application was received for initial review. Any training, document, accreditation, or appointment requirements will be communicated separately.",
  },
  "pos-waitlist": {
    type: "pos-waitlist", title: "Join the Free POS waitlist",
    fields: [name, email, mobile, { name: "business", label: "Business name" }, { name: "business_type", label: "Type of business", type: "select", options: ["Food / carinderia", "Sari-sari store", "Retail", "Services", "Online seller", "Other"] }],
    success: "You're on the waitlist. We'll email you when the POS is ready.",
  },
  "academy-waitlist": {
    type: "academy-waitlist", title: "Get notified when courses open",
    fields: [name, email, { name: "stage", label: "Your business stage", type: "select", options: STAGES }, { name: "topics", label: "Topics you want to learn" }],
    success: "Salamat! We'll email you when the first course is published.",
  },
  "tier-waitlist": {
    type: "tier-waitlist", title: "Join the paid-tier waitlist",
    fields: [name, email, mobile, { name: "tier", label: "Tier you're interested in", type: "select", options: ["Starter", "Micro", "Neo", "Pro", "Champion"], required: true }, { name: "needs", label: "Which benefits matter most to you?", type: "textarea" }],
    success: "Salamat! You're on the waitlist. No payment is collected on this website.",
  },
  "meetup-venue": {
    type: "meetup-venue", title: "Volunteer as a FLAME PH Meetup Venue", membersOnly: true,
    intro: "Offer your space for free or low-cost MSME meetups, workshops or chapter meetings. You choose when and how often.",
    fields: [name, email, { ...mobile, required: true, help: "Our chapter team will call or text you to visit and plan the first meetup." },
      { name: "venue_name", label: "Name of the venue or business", required: true, help: "Example: Aling Nena's Café, Barangay San Jose Hall, ABC Co-working." },
      { name: "venue_type", label: "What kind of place is it?", type: "select", required: true, options: ["Café or restaurant", "Store or showroom", "Office or co-working space", "Function room or events place", "School or training room", "Barangay hall or LGU facility", "Church or community center", "Cooperative office", "Other"], help: "Pick the closest one." },
      { name: "address", label: "Address or landmark", required: true, help: "Street and barangay, or a well-known landmark nearby." }, city, province,
      { name: "capacity", label: "How many people can sit comfortably?", type: "select", required: true, options: ["Up to 10", "11–25", "26–50", "51–100", "More than 100"], help: "A rough count is fine." },
      { name: "available_when", label: "When is the space usually free?", type: "select", required: true, options: ["Weekday mornings", "Weekday afternoons", "Weekday evenings", "Weekends", "Flexible, just ask"], help: "Choose the time that suits you best. We can agree on exact dates later." },
      { name: "cost", label: "Is there a cost to use the space?", type: "select", required: true, options: ["Free", "Free if participants buy food or drinks", "Small fee to cover costs", "Let's discuss"], help: "Many venues host for free in exchange for new customers and visibility." },
      { name: "facilities", label: "What can you provide?", type: "textarea", help: "Optional. For example: tables and chairs, TV or projector, Wi-Fi, sound system, parking, PWD access." },
      { name: "photos_url", label: "Link to photos of the space (Facebook page, Google Maps)", type: "url", help: "Optional. Helps our team picture the space before visiting." },
      { name: "host_ok", label: "I am the owner or am allowed to offer this venue for FLAME PH meetups.", type: "checkbox", required: true },
      NDA_FIELD],
    success: "Salamat! A FLAME PH chapter team member will contact you to visit the venue and plan a meetup.",
  },
  "fulfillment-waitlist": {
    type: "fulfillment-waitlist", title: "Join the Micro Fulfillment waitlist",
    intro: "Tell us if you want your products distributed (MSME brand owner), want to run a small fulfillment hub (hub operator), or both. This is a waitlist for the pilot; it does not commit you to anything.",
    submitLabel: "Join the waitlist",
    fields: [
      { name: "role", label: "I am joining as…", type: "select", required: true, options: ["MSME brand owner (I want my products distributed)", "Fulfillment hub operator (I have space, staff or riders)", "Both"], help: "Brand owner = you make or sell products. Hub operator = you can store, pack or deliver products for other MSMEs." },
      name, email, { ...mobile, required: true, help: "We will text or call you when the pilot opens in your area." },
      { name: "business", label: "Business name", required: true, help: "Your registered or trade name. If not registered yet, the name you use with customers." },
      { ...city, help: "Where your business or space is located." }, province,
      { name: "registration", label: "Is your business registered?", type: "select", required: true, options: ["DTI", "SEC", "CDA (cooperative)", "BMBE", "Barangay permit / Mayor's permit only", "Not yet registered"], help: "Choose the main registration you have. Not registered yet is okay; we can guide you." },
      { name: "products", label: "Brand owners: what products do you sell?", type: "textarea", help: "Only if you are a brand owner. Example: bottled sauces, dried fish, soap, snacks. Mention if any need refrigeration." },
      { name: "monthly_volume", label: "Brand owners: about how many orders or pieces do you sell per month?", type: "select", options: ["Below 100", "100–500", "501–2,000", "More than 2,000", "Just starting"], help: "A rough estimate helps us plan hub space." },
      { name: "target_areas", label: "Brand owners: where do you want your products to reach?", type: "textarea", help: "Cities, provinces or regions. Example: all of Luzon, Metro Cebu, Davao Region." },
      { name: "space_type", label: "Hub operators: what space do you have?", type: "select", options: ["Store or sari-sari store", "Bodega or stock room", "Garage or spare room", "Warehouse", "Office", "Other"], help: "Only if you want to be a hub operator. Choose the place where you could keep other MSMEs' products." },
      { name: "space_size", label: "Hub operators: about how big is the space?", type: "select", options: ["Small (a few shelves)", "Medium (a room)", "Large (a bodega or warehouse)"], help: "No need to measure. Just your best estimate." },
      { name: "delivery", label: "Hub operators: can you deliver or arrange pickups?", type: "select", options: ["Yes, I have my own riders or vehicle", "Yes, through courier partners", "Pickup only (customers or couriers collect)", "Not yet"], help: "This tells us if your hub can handle last-mile delivery in your area." },
      { name: "notes", label: "Anything else we should know?", type: "textarea", help: "Optional. Questions, concerns or ideas." },
      { name: "pilot_ok", label: "I understand this is a waitlist for a pilot. Joining does not guarantee a slot, and terms and fees will be explained before anything starts.", type: "checkbox", required: true },
    ],
    success: "You're on the Micro Fulfillment waitlist. We'll contact you when the pilot opens in your area.",
  },
  "manager-trainee": {
    type: "manager-trainee", title: "Apply for the Manager/CEO Training Program", partnership: true,
    intro: "Apprenticeship and management trainee program for future managers and CEOs, through Manager's Pizza and FLAME PH partners. Fill in what you can; you may send more documents later.",
    submitLabel: "Submit my application",
    fields: [
      name, email, { ...mobile, required: true, help: "For interview scheduling." }, city, province,
      { name: "age_ok", label: "I am at least 18 years old.", type: "checkbox", required: true },
      { name: "track", label: "Which program are you applying for?", type: "select", required: true, options: ["Apprenticeship (learn by working in an actual store)", "Management trainee (train to manage a branch or business)", "Not sure yet, please advise me"], help: "Apprenticeship is hands-on work in a store. Management trainee is a longer path toward running a branch or business." },
      { name: "status", label: "What are you doing now?", type: "select", required: true, options: ["Student", "Fresh graduate", "Employed", "Self-employed / business owner", "Looking for work", "OFW or returning OFW", "Other"] },
      { name: "education", label: "Highest education completed", type: "select", required: true, options: ["High school", "Senior high school", "Vocational / TESDA", "College undergraduate", "College graduate", "Master's degree or higher"] },
      { name: "school_course", label: "School and course", help: "Example: PUP, BS Business Administration, 2022." },
      { name: "work_history", label: "Work experience", type: "textarea", required: true, help: "List your jobs, most recent first: company, position, years worked and main duties. If you have no job yet, write about part-time work, school projects or family business." },
      { name: "management_years", label: "Years of experience leading people or running a business", type: "select", required: true, options: ["None yet", "Less than 1 year", "1–2 years", "3–5 years", "More than 5 years"], help: "Include supervising staff, leading a team, or running your own small business." },
      { name: "food_retail", label: "Have you worked in food service or retail?", type: "select", options: ["Yes", "No"] },
      { name: "credentials", label: "Trainings, certificates and credentials", type: "textarea", help: "Example: TESDA NC II, food safety training, licenses, awards, leadership roles." },
      { name: "resume_url", label: "Link to your resume or LinkedIn profile", type: "url", help: "Optional. A Google Drive or LinkedIn link. Make sure it can be opened by anyone with the link." },
      { name: "why", label: "Why do you want to become a manager or CEO?", type: "textarea", required: true, help: "Tell us your goals and what kind of business you dream of running." },
      { name: "availability", label: "When can you start?", type: "select", required: true, options: ["Immediately", "Within 1 month", "1–3 months", "After graduation"] },
      { name: "relocate", label: "Are you willing to train in another city?", type: "select", options: ["Yes", "No", "Depends on the location"] },
      { name: "forward_ok", label: "I allow FLAME PH to share this application with Manager's Pizza and FLAME PH partner companies for screening.", type: "checkbox", required: true },
    ],
    success: "Salamat! Your application was received. The Manager's Pizza and FLAME PH partners team will review it and contact you about next steps.",
  },
  "workshop-join": {
    type: "workshop-join", title: "Join FLAME PH workshops",
    intro: "Tell us how you want to take part: as a participant, as a speaker or mentor, or as an LGU or partner venue.",
    submitLabel: "Send my application",
    fields: [
      { name: "role", label: "I want to join as…", type: "select", required: true, options: ["Participant (I want to learn)", "Speaker or workshop facilitator", "Mentor", "LGU or partner venue"], help: "Participant = you will attend. Speaker or mentor = you will teach or guide. LGU or partner venue = your office or group will host a workshop." },
      name, email, { ...mobile, required: true, help: "We will text or call you about the next workshop near you." }, city, province,
      { name: "organization", label: "Business, office or organization (if any)", help: "Your business name, or your LGU or agency office if you are joining for them." },
      { name: "industry", label: "Your industry or field", type: "select", options: ["Food and beverage", "Retail and sari-sari", "Agriculture and fisheries", "Manufacturing", "Services", "Technology and IT", "Finance and accounting", "Legal", "Marketing and sales", "Government", "Education", "Other"], help: "Speakers and mentors: your area of expertise. Participants: your business or the business you plan to start." },
      { name: "experience", label: "Speakers and mentors: your experience and topics", type: "textarea", help: "Only for speakers and mentors. Years in business or profession, topics you can teach, past talks." },
      { name: "why", label: "Why do you want to join FLAME PH workshops?", type: "textarea", required: true, help: "A few sentences is enough. Tell us what you hope to learn, share or achieve." },
    ],
    success: "Salamat! We received your details and will contact you about upcoming workshops.",
  },
  "speaker-mentor-waitlist": {
    type: "speaker-mentor-waitlist", title: "Speaker and mentor waitlist",
    intro: "Join the list of resource speakers and mentors. We match you with workshops and chapters in your area and industry.",
    submitLabel: "Join the waitlist",
    fields: [
      { name: "role", label: "I want to volunteer as…", type: "select", required: true, options: ["Resource speaker", "Mentor", "Both"], help: "A speaker gives talks at workshops. A mentor guides a few MSMEs, one-on-one or in small groups." },
      name, email, { ...mobile, required: true, help: "We will text or call you when there is a workshop or mentee that fits you." },
      { ...city, help: "Where you can attend in person. Online-only volunteers can write their home city." }, province,
      { name: "industry", label: "Your main industry or field", type: "select", required: true, options: ["Food and beverage", "Retail and sari-sari", "Agriculture and fisheries", "Manufacturing", "Services", "Technology and IT", "Finance, tax and accounting", "Legal", "Marketing and sales", "Logistics", "Real estate", "Human resources", "Government and public service", "Education", "Other"], help: "The area where you have the most experience." },
      { name: "topics", label: "Topics you can teach or mentor on", type: "textarea", required: true, help: "Example: food costing, online selling, BIR registration, hiring your first staff, using AI for marketing." },
      { name: "experience", label: "Your experience and credentials", type: "textarea", required: true, help: "Years in business or profession, your role, licenses or certifications, past talks." },
      { name: "format", label: "How can you help?", type: "select", required: true, options: ["In person", "Online", "Either"], help: "In person means at workshops or chapter meetups near you." },
      { name: "hours", label: "Hours you can give per month", type: "select", options: ["1–2", "3–5", "6–10", "More than 10"], help: "Your best estimate. You can change it anytime." },
      { name: "profile_url", label: "LinkedIn, Facebook or website", type: "url", help: "Optional. Helps us introduce you to participants." },
      { name: "consent_list", label: "If approved, I agree to be listed publicly as a FLAME PH speaker or mentor.", type: "checkbox" },
    ],
    success: "Salamat! You're on the speaker and mentor waitlist. We'll contact you when a workshop or mentee matches your area and industry.",
  },
  "workshop-partner": {
    type: "workshop-partner", title: "Partner or sponsor waitlist", partnership: true,
    intro: "Tell us how your organization would like to support FLAME PH workshops. Joining the waitlist is not a commitment.",
    submitLabel: "Join the waitlist",
    fields: [
      name, email, { ...mobile, required: true, help: "Our partnerships team will contact you." },
      { name: "organization", label: "Organization name", required: true, help: "Example: Municipality of Lubao, DTI Region III, ABC Foods Inc., XYZ Foundation." },
      { name: "org_type", label: "Type of organization", type: "select", required: true, options: ["LGU", "National government agency (NGA)", "Company or CSR program", "Bank or financial institution", "School or university", "NGO or foundation", "Cooperative or association", "Media", "Other"], help: "Pick the closest one." },
      { name: "position", label: "Your position", help: "Example: PESO manager, CSR head, program officer." },
      { name: "support_type", label: "How would you like to help?", type: "select", required: true, options: ["Co-host a workshop (venue and participants)", "Sponsor a workshop (funds)", "In-kind support (food, materials, prizes)", "Provide speakers or trainers", "Long-term program partnership", "Not sure yet, let's talk"], help: "Choose the main one. We can discuss the rest on a call." },
      { name: "area", label: "Where would you like the workshop?", help: "City, municipality or province. Write 'Nationwide' or 'Online' if open." },
      { name: "budget", label: "Approximate support, if known", type: "select", options: ["In-kind only", "Below ₱25,000", "₱25,000–₱100,000", "Above ₱100,000", "To be discussed"], help: "Optional. Helps us plan the right size of workshop." },
      { name: "goals", label: "What do you hope to achieve?", type: "textarea", required: true, help: "Example: train 100 women entrepreneurs in our town, support a livelihood program, reach new MSME customers." },
    ],
    success: "Salamat! Your organization is on our partner and sponsor waitlist. Our partnerships team will contact you.",
  },
  volunteer: {
    type: "volunteer", title: "General volunteer sign-up",
    fields: [name, email, mobile, city, { name: "skills", label: "Skills and interests", type: "textarea", required: true }],
    success: "Salamat! We'll match you with a role.",
  },
};

export const FORM_TYPES = Object.keys(FORMS);
