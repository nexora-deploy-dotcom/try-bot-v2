# النشر المجاني: Neon + GitHub + Render

كل الخطوات دي مجانية 100% ومحتاجة كارت؟ **لا**.

## 1) قاعدة البيانات (Neon)

1. ادخل على https://console.neon.tech (حساب medosscf@gmail.com).
2. **New Project** → الاسم: `try-bot` → Region: أقرب ريجن (AWS eu-central-1 مثلًا) → Create.
3. من **Dashboard → Connection string** اختار **Node.js** وانسخ الرابط. شكله:

```
postgresql://USER:PASSWORD@ep-xxxx-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require
```

4. سيب الرابط ده لجاي في خطوة Render (متكتبهوش في الكود ولا في الريبو).

الجداول بتتعمل تلقائيًا أول ما البوت يقوم (`src/db/migrate.js`)، وتقدر تعملها يدوي بـ `npm run migrate`.

## 2) الريبو (GitHub)

- ريبو **عام** اسمه `try-bot-v2`.
- ممنوع أي ملف فيه أسرار: `.env` مستثنى في `.gitignore`، والتوكنز كلها على Render.

## 3) الخدمة (Render)

1. https://dashboard.render.com → **New → Web Service**.
2. اربط ريبو `try-bot-v2` (Public Git repository لو مش مربوط بحساب GitHub).
3. الإعدادات:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `node src/index.js`
   - **Plan:** Free
   - **Health Check Path:** `/healthz`
4. **Environment Variables:**

| المفتاح | القيمة |
| --- | --- |
| `DATABASE_URL` | رابط Neon (من الخطوة 1) |
| `DISCORD_TOKEN` | توكن البوت الجديد |
| `CLIENT_ID` | Application ID |
| `CLIENT_SECRET` | Client Secret (من OAuth2) |
| `GUILD_ID` | ID السيرفر (اختياري بس أسرع في تسجيل الأوامر) |
| `GROQ_API_KEY` | مفتاح Groq المجاني (للشات الذكي) |
| `KEEPALIVE_MINUTES` | `10` |

5. **Create Web Service** واستنى الديبلوي يخلص (2-3 دقايق).

## 4) بعد النشر

1. افتح `https://<اسم-الخدمة>.onrender.com/healthz` - لازم يرجع `{"ok":true,...}`.
2. في Discord Developer Portal → **OAuth2 → Redirects** ضيف:
   `https://<اسم-الخدمة>.onrender.com/auth/callback`
3. في **Bot** فعّل: `MESSAGE CONTENT INTENT` + `SERVER MEMBERS INTENT` + `PRESENCE INTENT`.
4. ادعُ البوت للسيرفر بصلاحية Administrator:
   `https://discord.com/oauth2/authorize?client_id=<CLIENT_ID>&permissions=8&scope=bot%20applications.commands`
5. في السيرفر:
   - `/welcome channel:#الترحيب`
   - `/ticket setup channel:#الدعم category:<كاتيجوري> staff:@فريق-الدعم`
   - `/levels channel:#المستويات`
   - `/islamic channel:#القرآن`
   - `/news add url:<rss> channel:#الأخبار`
   - `/roles panel channel:#الرتب roles:<@رتبة>`
   - `/tagrole set tag:TRY role:<@رتبة>`
6. اللوحة: `https://<اسم-الخدمة>.onrender.com` → دخول بديسكورد.

## ملاحظات Render المجاني

- الخدمة بتنام بعد 15 دقيقة بدون زيارات. البوت بيعمل ping لنفسه كل 10 دقايق (`KEEPALIVE_MINUTES`) فبتفضل صاحية.
- أول طلب بعد السكون بياخد ~30 ثانية.
- الديسك (ephemeral) - مفيش ملفات محفوظة، كل حاجة في Neon.

## التحديثات بعدين

أي push على `main` بيعمل deploy تلقائي. أو **Manual Deploy → Deploy latest commit**.
