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
};
