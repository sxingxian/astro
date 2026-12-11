import type { app } from "../app.ts";

/** App wording in Simplified Chinese, part 13: Zi Wei and Numbers inside Telegram. */
export const zhApp13: Partial<Record<keyof typeof app, string>> = {
  "app.tg.outside": "请在 Telegram 里从机器人打开这一页。",
  "app.tg.off": "这里暂时无法使用。请回到聊天，稍后再试。",
  "app.tg.expired": "这一页已打开一段时间。请关闭后从聊天里重新打开。",
  "app.tg.failed": "Astro 暂时无法确认你的身份。请关闭这一页，一分钟后再试。",
  "app.tg.back": "回到聊天",
  "app.tg.remember": "在这台手机上记住",
  "app.tg.remember_help": "保存在你手机的安全存储里，不在任何服务器上。你可以随时在这里删除。",
  "app.tg.remember_none": "这个 Telegram 应用无法安全保存，所以每次都需要重新填写。",
  "app.tg.forget": "在这台手机上删除我的资料",
  "app.tg.forgotten": "已在这台手机上删除。",
  "app.tg.change": "修改我的资料",
  "app.tg.ziwei_privacy": "你的命盘在这台手机上计算。出生日期、时间和城市不会发送给 Astro、机器人或任何 AI。",
  "app.tg.numbers_privacy": "你的出生日期只会发送给 Astro 来计算今天的数字，不会被保存，也不使用 AI。",
  "app.tg.adult": "我已年满 18 岁。",
  "app.tg.see_numbers": "查看我的数字",
  "app.tg.ask_title": "AI 解读",
  "app.tg.ask_intro": "选择要解读的内容，用 Telegram 星星付款。几分钟后解读会发到聊天里。",
  "app.tg.ask_note": "Astro 的 AI 只会收到排好的命盘和你的问题，不会收到你的出生资料。另外两个 AI 会检查解读。如果无法完成，你的星星会自动退回。",
  "app.tg.ask_sent": "谢谢。Astro 正在撰写并检查你的解读，几分钟后会发到聊天里。",
  "app.tg.ask_limit": "今天的 AI 解读已经用完了。请明天再试。",
  "app.tg.ask_paused": "AI 解读暂时休息中，没有扣款。请稍后再试。",
  "app.tg.ask_failed": "没有成功，也没有扣款。请再试一次。",
};
