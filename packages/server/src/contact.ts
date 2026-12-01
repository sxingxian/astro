/** Common endings of web addresses. A short list, so ordinary sentences with a missing space still pass. */
const TLD = "com|net|org|io|co|sg|my|me|app|dev|info|biz|xyz|ai|us|uk|ly|gg|tv|link|site|online|store|shop|page|bio|to|cn";
// The Chinese full stop too: "example。com" is a common way round link filters.
const LINK = new RegExp(`https?://|www\\.|\\b[a-z0-9-]+[.。](?:${TLD})(?![a-z])`, "i");
const PHONE = /(\d[\s().+-]*){7,}/;
// A phone number written in Chinese numerals: 一三八一二三四五六七八.
const CHINESE_PHONE = /([零〇一二三四五六七八九两壹贰叁肆伍陆柒捌玖][\s-]*){7,}/;
/**
 * WeChat and QQ by any of their usual names (微信, 威信, 薇信, V信, vx, wx, 扣扣…) and "add me" (加我), except where
 * 加我 is part of another word (参加我们, 增加我…).
 */
const CHINESE_CONTACT = /微信|威信|薇信|v信|(?<![a-z])(?:vx|wx|qq|wechat|weixin)(?![a-z])|扣扣|(?<![参增追附添施外更])加我/i;

/**
 * True when free text holds no way to reach someone: no email address, no phone-like run of 7+ digits, no link, and
 * no WeChat, QQ or "add me". Full-width letters and digits (１３８, ＠) are folded first, so they can't slip past.
 * Readers and the people they read for only talk through Astro.
 */
export function noContact(text: string): boolean {
  const t = text.normalize("NFKC");
  return !t.includes("@") && !PHONE.test(t) && !LINK.test(t) && !CHINESE_PHONE.test(t) && !CHINESE_CONTACT.test(t);
}
