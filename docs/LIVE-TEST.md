# Live test checklist (after the bot token is on Render)

Run in order in the server. Each line is a real check, not a guess.

## 0. Boot
- [ ] Render deploy is **Live** and `https://try-bot-v2.onrender.com/healthz` returns `{"ok":true,...,"bot":"TRY BOT#xxxx"}` (bot not null means the gateway connected).
- [ ] In the server, the bot shows online with its activity text.
- [ ] `/ping` answers and reports the guild count.

## 1. Dashboard
- [ ] `https://try-bot-v2.onrender.com` → «دخول بحساب ديسكورد» → the OAuth redirect is registered in the app.
- [ ] The guild list shows TRY Community with «البوت موجود ✅».
- [ ] Open each settings page once and save it: welcome, levels, tickets, applications, logs, ai, islamic, news.
- [ ] After saving welcome, `/welcome preview` still renders.

## 2. Welcome
- [ ] `/welcome channel #الترحيب`, `/welcome card` on, set `rulesChannel` + `supportChannel` in the dashboard.
- [ ] Join with a test account (or kick+rejoin the test account): the mention pings, the plate card shows the avatar inside the circle, the display name and «العضو رقم N».
- [ ] Goodbye: leave and confirm the leave message.

## 3. Tickets
- [ ] `/ticket setup channel:#الدعم category:<cat> staff:@فريق-الدعم log:#سجل-التذاكر`
- [ ] Panel shows: banner, sub-line, divider, dropdown «اختر نوع التكت...», «القوانين» button.
- [ ] «القوانين» opens the rules card.
- [ ] Open each of the five types once: دعم فني، طلب مكافأة، تقديم إدارة، شراكة، إبلاغ عن عضو.
- [ ] «تقديم إدارة» asks the form, then creates the ticket with the answers and قبول/رفض.
- [ ] In a ticket: استلام (rest of staff loses view), إضافة عضو, تسمية, نسخة المحادثة (HTML file), إغلاق, إعادة فتح, مسح.
- [ ] `/ticket stats` counts match.

## 4. Levels and roles
- [ ] Chat a few messages: XP rises (`/rank`), level-up announces if the channel is set.
- [ ] `/leaderboard` shows the top ten.
- [ ] `/autorole add`, then join with a test account: the role is applied.
- [ ] `/roles panel` → pick a role in the select → role added; pick again → removed.

## 5. Moderation and logs
- [ ] `/warn` a test account: DM arrives, case number increments, mod log posts.
- [ ] `/timeout`, `/kick`, `/ban`, then `/unban` with the id.
- [ ] Delete and edit a message: both appear in the log channel.
- [ ] Turn on link protection, post a discord.gg invite from a non-staff account: deleted + logged.

## 6. Tag role
- [ ] `/tagrole set tag:TRY role:@...`
- [ ] Put the tag in a test account's custom status: role appears within seconds (presence) or after `/tagrole scan`.
- [ ] Remove the tag: role goes.

## 7. Giveaways
- [ ] `/giveaway start prize:... duration:2m winners:1 invites:0 gate_members:0` — من صاحب السيرفر بس (أي حد تاني لازم يترفض)
- [ ] اضغط «شارك» من حسابين: العدّاد على الزر بيزيد لايف، والضغط تاني بيخرّجك
- [ ] `/giveaway end id:...` → الفايزين بيتعلنوا في الروم، ولكل فايز تكت تسليم `ticket-000X`، وسطر `giveaway_draws` فيه seed + pool_hash
- [ ] `/giveaway reroll id:...` → سحب جديد بنفس الشروط، وصف تدقيق تاني في الجدول
- [ ] `/giveaway cancel id:...` → الكارت بيتقفل ومفيش فايزين
- [ ] Entry button toggles; entries list updates; after 2 minutes the winner is announced and the card is edited.

## 8. Quotes and Islamic
- [ ] `/quote add` on a reply → card posts in the quote channel.
- [ ] Right-click a message → Apps → «حفظ كاقتباس» → card posts.
- [ ] `/hadith` shows the text, its takhrij and grade, and the source link opens.
- [ ] `/dua`, `/quran 2:255`, `/quiz` (answer a question, check the score).
- [ ] `/islamic channel` + daily verse and hadith appear at the set hour.

## 9. AI and news
- [ ] With GROQ_API_KEY set: `/ask` answers; mentioning the bot in an AI channel answers; the daily quota message appears after the limit.
- [ ] `/news suggested` → add one feed → a new item posts within 30 minutes; a second poll does not repost the same item.

## 10. Close-out
- [ ] Remove the test ticket channels and test cases.
- [ ] Report the bot's permissions actually needed (Administrator can be reduced later to: Manage Channels, Manage Roles, Manage Messages, Kick, Ban, Moderate Members, View Audit Log, Send Messages, Embed Links, Attach Files, Read Message History, Use External Emojis).
- [ ] Revoke the temporary GitHub token used for the pushes.
