import { DOC_LIMITS } from "./doc.ts";
import type { EntrySpec } from "./types.ts";

const where = "Its own page in the app";

/**
 * Writes a default page as a document from short lines: "## " a title, "### " a section heading, "- " a list item
 * (next to each other, one list), anything else a paragraph. A leading "**words**" is bold. Words in braces, such as
 * {business_name}, are filled in from Portal → Site settings → Business details when the page is shown.
 */
function page(lines: string[]): string {
  type Run = { t: "text"; text: string; b?: true };
  const runs = (s: string): Run[] => {
    const m = /^\*\*(.+?)\*\*(.*)$/.exec(s);
    return m ? [{ t: "text", text: m[1]!, b: true }, ...(m[2] ? [{ t: "text" as const, text: m[2] }] : [])] : [{ t: "text", text: s }];
  };
  const blocks: ({ t: "h2" | "h3" | "p"; c: Run[] } | { t: "ul"; items: Run[][] })[] = [];
  for (const line of lines) {
    const last = blocks.at(-1);
    if (line.startsWith("- ")) {
      if (last?.t === "ul") last.items.push(runs(line.slice(2)));
      else blocks.push({ t: "ul", items: [runs(line.slice(2))] });
    } else if (line.startsWith("### ")) blocks.push({ t: "h3", c: runs(line.slice(4)) });
    else if (line.startsWith("## ")) blocks.push({ t: "h2", c: runs(line.slice(3)) });
    else blocks.push({ t: "p", c: runs(line) });
  }
  return JSON.stringify({ v: 1, blocks });
}

/**
 * Default legal pages: drafts written to match how Astro works (1 Dec 2026), shown until the owner publishes their
 * own in Portal → Text → Legal. They aren't legal advice; a Singapore lawyer should review them before launch.
 */
const terms = page([
  "## Terms of use",
  "Effective {effective_date}",
  "These terms are an agreement between you and {business_name} (UEN {business_uen}), {business_address} (\"Astro\", \"we\", \"us\"). They cover the Astro website and app. By using Astro you agree to them. If you don't agree, please don't use Astro.",
  "### 1. Who can use Astro",
  "Astro is for people aged 18 and over. By creating an account or paying for a reading, you confirm you're 18 or older.",
  "### 2. What Astro is, and isn't",
  "Astro offers tarot draws and readings for reflection and entertainment. A reading is a prompt to think, not a prediction or a fact about your future.",
  "Nothing in Astro is medical, mental health, legal, financial or other professional advice. Don't use a reading to make decisions about your health, safety, money or legal matters. If you're in crisis or thinking about harming yourself, contact your local emergency services or a crisis line straight away.",
  "### 3. Free and paid features",
  "- **Free for everyone:** a daily one-card draw.",
  "- **Free with an account:** the daily three-card spread, your journal, patterns and check-ins, logging draws from your own physical deck, sharing a draw as an image, and seasonal spreads (Lunar New Year, Mid-Autumn, New Year's Eve and your birthday), each once per season while it's open.",
  "- **Paid readings:** you can ask one question and pay for a reading of it, written by AI or by a real reader. You can also pay for an AI reading of a draw from your own deck or of a seasonal spread. Prices are shown in your currency before you pay. Payments are taken by Stripe; we never see or store your card number.",
  "We may limit how many paid readings one person can buy in a day.",
  "### 4. Your account",
  "- Use your own email address and keep your password and authenticator to yourself. You're responsible for what happens in your account.",
  "- One person per account. Don't create accounts for anyone else or share yours.",
  "- The birthday you save for the birthday spread can be changed once every 300 days.",
  "- You can delete a free reading, download your data, or delete your account at any time in the app. While a paid reading is still being prepared, you'll need to wait until it's delivered or refunded before deleting your account.",
  "### 5. How the cards are drawn",
  "Our server shuffles each deck before you pick and shows its fingerprint. After the reading you can check the fingerprint against the full shuffle, so you can see the cards weren't changed after you picked. When a draw comes from a physical deck, yours or a reader's, the reading says so, and that draw can't be checked this way.",
  "### 6. AI readings",
  "One AI service writes the reading and two other AI services check it against the cards, their meanings and our safety rules. If they find a problem, the reading is rewritten once. If it still doesn't pass, or no AI service can complete it, you're refunded in full automatically. We don't read questions about self-harm, medical emergencies, abuse or legal action; if you ask one, you're refunded.",
  "A reading is written in the language you use Astro in (English or Simplified Chinese).",
  "Under a ready AI reading you can ask once to \"Challenge this reading\": the strongest other reading of the same cards, written and checked the same way. It may be free or paid, as shown on the button. A paid challenge that can't be written is refunded automatically.",
  "### 7. Readings by a real reader",
  "- You can choose a reader or let any available reader take your request. You, or the reader, pick the cards.",
  "- A chosen reader has a set time to accept. If they don't, your request goes to the other readers.",
  "- Each reading has a deadline, shown when you ask. If no reader delivers it by then, you're refunded in full automatically.",
  "- Until a reader takes your request, you can cancel it for a full refund.",
  "- Replies may be checked by AI services before you see them. Readers can't share or ask for contact details.",
  "- After your reading arrives, you can ask one follow-up question within the time shown. If the follow-up isn't answered in time, we'll tell you; contact us if you'd like a refund.",
  "Readers are independent people we invite and approve. They aren't our employees, and their readings are their own views.",
  "### 8. Reviews of readers",
  "Within 30 days of a reader's reading arriving, you can give it 1 to 5 stars and, when comments are open, a short comment. Reviews are anonymous: nobody, including the reader, sees who wrote them. Don't include contact details, links or anything that could identify you or someone else. We may remove comments that break these terms, and readers can report a review to us.",
  "### 9. Refunds",
  "- Refunds in sections 6 and 7 happen automatically and are always for the full amount.",
  "- A delivered reading isn't refunded automatically. If something's wrong with it, use **Report a problem** on the reading or email {support_email}, and we'll look at it fairly.",
  "- Refunds go back to the card or payment method you paid with. Your bank usually shows them within 5 to 10 business days.",
  "- Nothing in these terms takes away rights you have under consumer protection law.",
  "### 10. Using Astro fairly",
  "Don't:",
  "- harass, threaten or exploit readers, staff or other people, or ask for their contact details;",
  "- use Astro for anything unlawful, or to upload anything harmful;",
  "- try to get around limits, payments or security, or access accounts or data that aren't yours;",
  "- copy Astro at scale, scrape it, or overload it.",
  "We may suspend or close accounts that break these terms. If we close your account while a paid reading is unfinished, we'll refund it.",
  "### 11. Content",
  "Astro's card meanings, wording, design and code belong to us or our licensors. Your questions, notes and journal stay yours. You let us store and use them only to run Astro for you, as our Privacy notice explains. When you share a draw as an image, you choose where it goes.",
  "### 12. Changes and availability",
  "We may change, pause or stop parts of Astro, including which seasonal spreads are offered. We'll tell you before a change that affects something you've paid for. We may update these terms; the effective date above shows the current version, and we'll let you know about significant changes before they apply.",
  "### 13. Liability",
  "We provide Astro with care, but we can't promise it will always be available or free of errors. As far as the law allows, we aren't liable for indirect or consequential loss, or for decisions you make based on a reading, and our total liability to you is limited to the amount you paid for the reading concerned. Nothing here limits liability that can't be limited by law.",
  "### 14. Language, law and contact",
  "Astro is offered in English and Simplified Chinese. These terms are written in English; if a translation ever differs, the English version applies.",
  "These terms are governed by the laws of Singapore, and the courts of Singapore have jurisdiction. Questions about these terms: {support_email}."
]);

const privacy = page([
  "## Privacy notice",
  "Effective {effective_date}",
  "This notice explains what personal data {business_name} (UEN {business_uen}) (\"Astro\", \"we\", \"us\") collects when you use Astro, why, and the choices you have. We follow Singapore's Personal Data Protection Act 2012 (PDPA).",
  "### 1. What we collect",
  "- **Account details:** your email address, name or nickname, and password (stored only as a one-way hash), when you create an account. We use them to run your account, sign you in and email you about it.",
  "- **Your settings:** your time zone (so your daily draw and seasonal spreads follow your own day), your language, and, if you add it, your birthday as a month and day only (for the birthday spread).",
  "- **Zi Wei Dou Shu birth details,** if you save a chart: your date and time of birth, the city you were born in, the \"calculate as\" choice and the chart worked out from them. They're encrypted with a key only the app holds, our staff can't open them, and you can delete them on the Chart page. If you only read your month without an account, your details stay on your device and aren't sent to us. If you ask a real reader for a Zi Wei reading, that reader sees your birth date, time and city with the chart (never your name) while they work on it, and they're deleted from the request once it closes. AI services only ever get the chart.",
  "- **Numbers details,** if you turn Numbers on: your date of birth, the \"calculate as\" choice, whether you use Cantonese number sounds and, if you enter your name, only the number worked out from it (the name stays on your device). We also keep the numbers worked out for each day you open Numbers, and any \"Feels right\" or \"Not for me\" marks you give, for 90 days, so the day's numbers stay the same, you can look back, and your marks can shape your later lists. For 2 years we keep a short record of each day's pattern numbers and your marks on them, so your lists can learn what feels like yours. All of this is encrypted with a key only the app holds, our staff can't open it, and you can turn Numbers off at any time, which deletes it.",
  "- **Authenticator settings,** when you turn on two-step sign-in, to protect your account.",
  "- **Your draws, notes and check-ins,** including draws you log from your own deck and seasonal spreads, to show your readings, journal and patterns.",
  "- **Your questions, the cards drawn and the readings,** when you buy a paid reading or a challenge, to write, check and deliver it.",
  "- **Reviews you write,** to show readers' ratings. We keep which reading a review belongs to, so each reading is reviewed once, but nobody else can see who wrote it.",
  "- **Payment status and amount,** to confirm payment and make refunds. Stripe handles your card details; we never receive them.",
  "- **Sign-in records** (IP address, browser and device type), to keep you signed in and spot misuse.",
  "- **A scrambled (hashed) form of your IP address,** when you draw as a guest or staff make changes, to enforce daily limits and keep an audit trail.",
  "- **Counts,** such as how many share images or downloads were made in a day, to see which features help. These are totals with no person recorded.",
  "Share images are made on your own device; we don't receive or store them.",
  "If you're a reader, we also keep your reader profile, the languages you read in, the readings you write, the reviews you receive, your earnings and payout records, and your agreement to the Reader guidelines. Your private log of outside readings is visible only to you.",
  "We don't sell your personal data, show ads, or use your data to train AI models.",
  "### 2. Who we share it with",
  "We share only what each service needs to do its job for us:",
  "- **Cloudflare** runs the website and app and protects them from attacks.",
  "- **Neon** stores our database, in Singapore.",
  "- **Resend** sends our emails.",
  "- **Stripe** takes payments and makes refunds.",
  "- **AI services** (such as Anthropic, OpenAI and Google) write and check AI readings and challenges, and may check readers' replies. They receive your question, the cards, the reading and its language only, never your name, email or account.",
  "- **Readers** see your first name or nickname and your question, never your email or account details.",
  "- **Superior Niko,** another Midnight Poetry Studio app, only if you link it yourself. It can then ask for the names of your cards, never your notes, questions or readings marked private. You can end the link in your account at any time.",
  "We may also disclose data when the law requires it.",
  "### 3. Data handled outside Singapore",
  "Some of these services process data outside Singapore, including in the United States. When we transfer personal data overseas, we take steps, such as contractual protections, so that it's protected to a standard comparable to the PDPA.",
  "### 4. How long we keep it",
  "We keep your account data until you delete your account. Deleting it removes your profile, settings, draws, journal, check-ins, reviews and paid readings from Astro straight away. You can also delete a single free reading at any time; its cards, notes and check-in go with it. Stripe keeps its own record of your payments under its privacy policy. For readers, we keep earnings and payout records for as long as tax and accounting law requires. Security records, such as sign-in logs, are kept only as long as needed to protect Astro.",
  "### 5. Your choices and rights",
  "- See and update most of your data in the app.",
  "- Mark a reading private: it can't be shared, and it's left out of your download unless you choose to include it.",
  "- Download a copy of your data from Account → Privacy → Download my data.",
  "- Delete a free reading, or your whole account, in the app.",
  "- Ask us for a copy of the personal data we hold about you, or to correct it.",
  "- Withdraw your consent to how we use your data. Some of Astro may stop working for you if you do.",
  "To make a request, email our Data Protection Officer. We'll reply within 30 days, or tell you if we need longer.",
  "### 6. Keeping it safe",
  "We use encryption in transit, hashed passwords, two-step sign-in for staff and readers, and strict access controls. If a data breach is likely to cause you significant harm, we'll tell you and the Personal Data Protection Commission as the law requires.",
  "### 7. Cookies",
  "We use only the cookies Astro needs: to sign you in, keep it secure and fast, and remember your language. We don't use advertising or tracking cookies.",
  "### 8. Changes to this notice",
  "When we change this notice, we'll update the effective date above and tell you about significant changes before they apply. This notice is written in English; if a translation ever differs, the English version applies.",
  "### 9. Contact",
  "Data Protection Officer: {dpo_name}, {dpo_email}",
  "{business_name}, {business_address}"
]);

const guidelines = page([
  "## Reader guidelines",
  "Effective {effective_date}",
  "Thank you for reading with Astro. People come to us with questions that matter to them. These guidelines keep that safe for them and fair for you. You agree to them when you accept the reader role, and again whenever they change.",
  "### 1. Read with care",
  "- Read the cards that were drawn, and write for the person and their question, in the language they asked in.",
  "- Be kind, honest and plain. Offer reflection, not certainty. Don't predict death, illness, disasters or exact events.",
  "- Don't give medical, mental health, legal or financial advice. If a question needs a professional, say so gently.",
  "- If a question suggests someone may be in danger or thinking about harming themselves, don't read it. Press **Give it back to the queue** and email {support_email} straight away.",
  "### 2. Protect privacy",
  "- You'll see only the person's first name or nickname and their question. Never try to find out who they are.",
  "- Never share or ask for contact details, social media handles or links, and never invite someone to meet or pay you outside Astro. Replies that contain them can't be sent.",
  "- Don't copy, share or keep questions or readings outside Astro.",
  "- Your log of outside readings is private to you. Record only the details the log asks for, with the client's agreement.",
  "### 3. Draw honestly",
  "- When you pick from Astro's sealed deck, the shuffle can be checked by the person.",
  "- When you draw from your own physical deck, record exactly the cards and orientations you drew, in order. Never choose cards to suit a reading.",
  "### 4. Zi Wei Dou Shu readings",
  "Only readers the owner or an admin has approved for Zi Wei Dou Shu are offered Zi Wei requests.",
  "- You'll see the person's chart, their question, and the birth details the chart was cast from: date, time, city, sun time and how it was calculated. You won't see their name; the request has a number like ZW-4F2A instead.",
  "- Birth details are shown only while you hold the request and are removed from your Desk when it closes. Never copy, keep or share them, and never use them to find out who someone is.",
  "- Read the chart that was cast. Don't recast it with other details, and don't ask for more birth details or a photo.",
  "- Offer reflection on tendencies and timing, not fixed fate. The same rules on death, illness, disasters and professional advice apply.",
  "- Zi Wei requests have their own deadline, shown on each request.",
  "### 5. Keep to time",
  "- Accept or pass on requests offered to you within the time shown. Passing is always fine.",
  "- Once you take a request, it's held for you for a set time and must be sent before its deadline. If you can't finish, give it back to the queue so another reader can.",
  "- A request whose hold runs out goes back to the other readers. Missed deadlines mean the person is refunded, so please only take what you can finish.",
  "- Turn off \"taking requests\" when you're away.",
  "### 6. Checks before sending",
  "Your replies may be checked by AI services before the person sees them, and Astro may require this for any reader. If a reply is flagged, you'll see why, and you can edit it and send it again. The checks see the question, the cards and your reply, never who you or the person are.",
  "### 7. Your profile and reviews",
  "Your display name, short bio, focus areas and the languages you read in are shown to people choosing a reader. Profile changes wait for approval. Use a name you're happy for people to see, and don't include contact details.",
  "People can review your readings anonymously. You'll see your reviews on your Desk and can report one you think breaks the rules. Never ask for, offer anything for, or reply to a review outside Astro.",
  "### 8. Earnings and payouts",
  "- You earn the share shown on your Desk for each paid reading you deliver. Readings bought in test mode earn nothing.",
  "- If a reading is refunded, its earning is reversed. If it was already paid out, the amount comes off your next payout.",
  "- We pay you each month, by the method we agree with you, and mark the payment in Astro so you can see it.",
  "- You read as an independent reader, not as our employee. You're responsible for your own taxes.",
  "### 9. When things go wrong",
  "We may pause your requests, require checks on your replies, or remove the reader role if these guidelines aren't followed, or to protect people using Astro. If the role is removed, any requests you hold go straight back to the other readers. Questions about these guidelines: {support_email}."
]);

/** The long legal pages. Each is a document (see doc.ts) and is published on its own. */
export const legal = {
  "legal.terms": { group: "Legal", label: "Terms of use", where, format: "doc", max: DOC_LIMITS.bytes, default: terms },
  "legal.privacy": { group: "Legal", label: "Privacy notice", where, format: "doc", max: DOC_LIMITS.bytes, default: privacy },
  "legal.guidelines": { group: "Legal", label: "Reader guidelines", where: "Shown to readers when they accept the role, and again when it changes", format: "doc", max: DOC_LIMITS.bytes, default: guidelines }
} as const satisfies Record<`legal.${string}`, EntrySpec>;
