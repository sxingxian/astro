import type { email } from "../email.ts";

/** Emails in Simplified Chinese, sent to people whose language is Chinese. Same keys and placeholders as email.ts. */
export const zhEmail: Record<keyof typeof email, string> = {
  "email.footer": "你收到这封邮件，是因为你的 Astro 账户有相关操作。如果这不是你本人，可以忽略这封邮件。",

  "email.verify.subject": "确认你的 Astro 邮箱",
  "email.verify.title": "确认你的邮箱",
  "email.verify.line1": "欢迎来到 Astro。请确认你的邮箱地址，完成账户注册。",
  "email.verify.line2": "此链接一小时后失效。",
  "email.verify.button": "确认邮箱",

  "email.reset.subject": "重置你的 Astro 密码",
  "email.reset.title": "重置你的密码",
  "email.reset.line1": "有人申请重置你的 Astro 账户密码。如果是你本人，请使用下面的链接。",
  "email.reset.line2": "此链接一小时后失效。重置密码后，你在其他设备上的登录都会退出。",
  "email.reset.button": "设置新密码",

  "email.registered.subject": "你已经有 Astro 账户了",
  "email.registered.title": "你已经有账户了",
  "email.registered.line1": "有人尝试用这个邮箱注册 Astro 账户，但你已经有一个账户。",
  "email.registered.line2": "如果是你本人，请直接登录；如果忘记了密码，可以重置。",
  "email.registered.button": "登录",

  "email.invite.subject": "邀请你加入 Astro",
  "email.invite.title": "邀请你以{role}身份加入 Astro",
  "email.invite.line1": "打开链接即可接受邀请。你需要用这个邮箱登录 Astro（或注册账户），并用身份验证器应用开启两步验证登录。完成后，你的权限才会生效。",
  "email.invite.line2": "此邀请将于 {date} 失效。如果你没有预料到这封邮件，可以忽略它。",
  "email.invite.button": "接受邀请",
  "email.invite.role_admin": "管理员",
  "email.invite.role_moderator": "版主",
  "email.invite.role_reader": "塔罗师",

  "email.offer.subject": "Astro 为你提供了一个角色",
  "email.offer.title": "你获得了{roles}的邀请",
  "email.offer.line1": "打开 Astro 并登录这个账户即可查看邀请。你需要用身份验证器应用开启两步验证登录，塔罗师还需要同意塔罗师守则。在你接受之前，什么都不会改变。",
  "email.offer.line2": "此邀请将于 {date} 失效。如果你没有预料到这封邮件，可以忽略它。",
  "email.offer.button": "查看邀请",
  "email.offer.role_reader": "塔罗师角色",
  "email.offer.role_moderator": "版主角色",
  "email.offer.role_admin": "管理员角色",
  "email.offer.and": "和",

  "email.ai_key.subject": "Astro：一个 AI 服务密钥已被更改",
  "email.ai_key.title": "一个 AI 服务密钥已被更改",
  "email.ai_key.line1": "{service} 的密钥已由 {by} 于 {date} 更换，现在的末四位是 {last4}。",
  "email.ai_key.line2": "如果这不是你或你信任的人所为，请登录管理后台，更换密钥，并查看审计日志。",

  "email.ready.subject": "你的解读已经完成",
  "email.ready.title": "你的解读已经完成",
  "email.ready.line1": "你在 {date} 的{spread}解读已经写好，并经过另外两个 AI 服务的核对，正在你的日记里等你。",
  "email.ready.line2": "为保护你的隐私，这封邮件不包含你的问题或解读内容。",
  "email.ready.button": "打开你的解读",
  "email.ready.spread_one": "单张牌",
  "email.ready.spread_three": "三组对牌",

  "email.refunded.subject": "你的款项已退还",
  "email.refunded.title": "你的款项已退还",
  "email.refunded.line1": "我们没能给你一份通过核对的解读，因此已全额退还你支付的 {amount}。",
  "email.refunded.line2": "视你的银行而定，退款通常会在 5–10 天内出现在你的账单上。你的问题已保存在日记中，如果想再问一次可以随时查看。",
  "email.refunded.button": "打开日记",

  "email.price_changed.subject": "Astro：一个价格已被更改",
  "email.price_changed.title": "一个价格已被更改",
  "email.price_changed.line1": "{what} 已由 {by} 于 {date} 从 {from} 改为 {to}。",
  "email.price_changed.line2": "如果这不是你所为，请登录管理后台，查看定价和审计日志。",
  "email.price_changed.subject_many": "Astro：{count} 个价格已被更改",
  "email.price_changed.title_many": "{count} 个价格已被更改",
  "email.price_changed.summary": "由 {by} 于 {date} 更改：",
  "email.price_changed.item": "{what}：从 {from} 改为 {to}",

  "email.manual_refund.subject": "Astro：一笔订单已在管理后台退款",
  "email.manual_refund.title": "一笔订单已退款",
  "email.manual_refund.line1": "{by} 于 {date} 向 {account} 退款 {amount}。原因：{reason}。",
  "email.manual_refund.line2": "如果这不在预期之中，请登录管理后台，查看订单与退款以及审计日志。",

  "email.reader_offered.subject": "有一个解读请求在等你",
  "email.reader_offered.title": "{name} 请你为 TA 解读",
  "email.reader_offered.line1": "一份{spread}解读正在你的工作台上等你。请在 {hours} 小时内接受或放弃，否则它会转给另一位塔罗师。",
  "email.reader_offered.line2": "为保护对方的隐私，这封邮件不包含 TA 的问题。",
  "email.reader_offered.button": "打开你的工作台",

  "email.reader_digest.subject": "Astro 上有解读请求在等待",
  "email.reader_digest.title": "有解读请求在等待",
  "email.reader_digest.line1": "公开队列中等待的请求：{count} 个。先认领的塔罗师接单。",
  "email.reader_digest.line2": "在你接受请求期间，这封邮件每天最多发送一次。",
  "email.reader_digest.button": "打开你的工作台",

  "email.reader_hold_ending.subject": "你保留的一份解读即将到期",
  "email.reader_hold_ending.title": "你的保留即将到期",
  "email.reader_hold_ending.line1": "你认领的一份解读还在等你回复。",
  "email.reader_hold_ending.line2": "请尽快发送，否则保留到期后它会回到队列中。",
  "email.reader_hold_ending.button": "打开你的工作台",

  "email.reader_follow_up.subject": "有一个追问在等你",
  "email.reader_follow_up.title": "你收到了一个追问",
  "email.reader_follow_up.line1": "你解读过的一位用户提出了 TA 唯一的一次追问。请在你的工作台上回答。",
  "email.reader_follow_up.line2": "为保护对方的隐私，这封邮件不包含追问内容。",
  "email.reader_follow_up.button": "打开你的工作台",

  "email.reader_flagged.subject": "你的回复需要再看一下",
  "email.reader_flagged.title": "核对服务标记了你的回复",
  "email.reader_flagged.line1": "AI 核对服务在你的回复中发现了一些问题，所以它还没有发出。",
  "email.reader_flagged.line2": "相关说明在你的工作台上。请修改回复后重新发送。",
  "email.reader_flagged.button": "打开你的工作台",

  "email.reader_ready.subject": "你的解读已经完成",
  "email.reader_ready.title": "你的塔罗师已经回复",
  "email.reader_ready.line1": "你在 {date} 的{spread}解读已经完成，塔罗师的回复正在你的日记里等你。",
  "email.reader_ready.line2": "为保护你的隐私，这封邮件不包含你的问题或回复内容。",
  "email.reader_ready.button": "打开你的解读",

  "email.reader_assigned.subject": "有一份解读分配给了你",
  "email.reader_assigned.title": "你的工作台上有一份解读",
  "email.reader_assigned.line1": "Astro 团队把 {name} 的一份{spread}解读交给了你，它现在就在你的工作台上。",
  "email.reader_assigned.line2": "为保护对方的隐私，这封邮件不包含 TA 的问题。",
  "email.reader_assigned.button": "打开你的工作台",

  "email.reader_reassigned.subject": "一份解读已转给另一位塔罗师",
  "email.reader_reassigned.title": "一份解读已转走",
  "email.reader_reassigned.line1": "你保留的一份解读已转给另一位塔罗师，所以它不再出现在你的工作台上。",
  "email.reader_reassigned.line2": "你无需做任何事。",

  "email.follow_up_answered.subject": "你的追问有回答了",
  "email.follow_up_answered.title": "你的塔罗师已经回答",
  "email.follow_up_answered.line1": "你的塔罗师已经回答了你的追问，回答和解读一起放在你的日记里。",
  "email.follow_up_answered.line2": "为保护你的隐私，这封邮件不包含你的问题或回答内容。",
  "email.follow_up_answered.button": "打开你的解读",

  "email.follow_up_delayed.subject": "你的追问需要更长时间",
  "email.follow_up_delayed.title": "你的追问需要更长时间",
  "email.follow_up_delayed.line1": "你的塔罗师没能按时回答你的追问。",
  "email.follow_up_delayed.line2": "我们已经通知 Astro 团队，他们会跟进处理。",

  "email.payout_marked.subject": "一笔款项已标记为已支付",
  "email.payout_marked.title": "你 {month} 的收入",
  "email.payout_marked.line1": "Astro 已将你 {month} 的收入标记为已支付：{amounts}。",
  "email.payout_marked.line2": "你可以在工作台的“收入”中查看详情。",

  "email.owner_no_reader.subject": "Astro：一份解读没有塔罗师接单",
  "email.owner_no_reader.title": "没有塔罗师接下一份解读",
  "email.owner_no_reader.line1": "解读 {ref} 没有塔罗师按时接单，因此正在全额退款。",
  "email.owner_no_reader.line2": "请登录管理后台查看订单与退款。",

  "email.owner_follow_up_missed.subject": "Astro：一个追问没有得到回答",
  "email.owner_follow_up_missed.title": "一个追问没有得到回答",
  "email.owner_follow_up_missed.line1": "解读 {ref} 的塔罗师没有按时回答追问。",
  "email.owner_follow_up_missed.line2": "请登录管理后台，打开塔罗师页面跟进。",

  "email.owner_profile_waiting.subject": "Astro：有一份塔罗师资料待审核",
  "email.owner_profile_waiting.title": "一份塔罗师资料需要审核",
  "email.owner_profile_waiting.line1": "{name} 修改了 TA 的塔罗师资料。在你批准之前，修改不会显示。",
  "email.owner_profile_waiting.line2": "请登录管理后台，打开塔罗师页面。"
};
