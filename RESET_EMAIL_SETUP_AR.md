# حل مشكلة عدم وصول إيميلات Forgot Password لـ `@kamamanufacturing.com`

> **مهم (بدون كارت فيزا / بدون Blaze):** لو مش عايز تربط أي كارت بـ Firebase، استخدم الدليل المجاني الجديد **`FREE_GMAIL_RESET_APPS_SCRIPT_AR.md`** (Google Apps Script + إيميل استرداد شخصي Gmail) — بيشتغل مجاناً 100% من المتصفح! الملف ده محفوظ فقط كمرجع بديل لطريقة Cloud Functions (Blaze).

تم التأكد من سجل الإيميل الخاص بالشركة (`MX Record`):
`kamamanufacturing-com.mail.protection.outlook.com`

هذا يعني أن إيميلات الشركة على **Microsoft 365 / Exchange Online Protection**، ولهذا يقوم فلتر الحماية بحجز أو رفض إيميلات Firebase الافتراضية (`noreply@kama-mobile-app.firebaseapp.com`).

---

## هل يمكن أن يرسل `ahmed.nasser96.ai@gmail.com` الإيميلات أوتوماتيك؟

* **من صفحة الويب (GitHub Pages) مباشرةً؟ لا** — لأن وضع باسورد Gmail أو App Password داخل ملفات الجافاسكريبت يعرّض حسابك للسرقة فوراً، كما أن المتصفح نفسه لا يرسل SMTP.
* **عبر Firebase Cloud Function مجانية (الطريقة الصحيحة والآمنة)؟ نعم!**
  تُحفظ كلمة سر التطبيق (`Gmail App Password`) مشفّرة داخل **Google Secret Manager** (لا تُرفع على GitHub أبداً)، وتقوم الدالة بتوليد رابط إعادة التعيين الحقيقي من Firebase وإرساله بتوقيع **Gmail رسمي** من `ahmed.nasser96.ai@gmail.com`.

---

## الخيار 1 (مُجهّز بالكامل): الإرسال التلقائي من `ahmed.nasser96.ai@gmail.com`

*(ملاحظة: Cloud Functions تتطلب تفعيل خطة **Blaze** في Firebase — لكن الحد المجاني يكفي 2 مليون استدعاء شهرياً، فالتكلفة الفعلية **0 جنيه** للاستخدام العادي للشركة).*

1. من حساب **`ahmed.nasser96.ai@gmail.com`**:
   * فعّل **التحقق بخطوتين (2-Step Verification)**.
   * ادخل على `myaccount.google.com/apppasswords` وأنشئ **App Password** باسم `KAMA Mobile Reset` (كود من 16 حرف).
2. على جهاز كمبيوتر فيه Node.js وFirebase CLI:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase init functions   # اختر مشروع kama-mobile-app (JavaScript)
   ```
3. داخل مجلد `functions/`:
   ```bash
   npm install nodemailer
   ```
   انسخ محتوى الملف `server_setup/reset-email-function.js` داخل `functions/index.js`.
4. احفظ الـ App Password داخل Secret Manager (وليس داخل الكود!):
   ```bash
   firebase functions:secrets:set GMAIL_APP_PASSWORD
   firebase deploy --only functions
   ```
5. خذ رابط الدالة اللي هيظهرلك بعد الـ Deploy (مثلاً `https://europe-west1-kama-mobile-app.cloudfunctions.net/sendCompanyPasswordReset`) وحطّه في المتغير التالي داخل `firebase-auth.js`:
   ```js
   export const CUSTOM_RESET_WEBHOOK_URL = 'https://...';
   ```
6. بعد كده، أي موظف يضغط **Forgot Password?** هيوصله الإيميل أوتوماتيك من **`ahmed.nasser96.ai@gmail.com`** فوراً!

---

## الخيار 2 (بديل جاهز بدون Blaze أو Cloud Function): طلبات الأدمن + Microsoft 365

في **v3.0.1**، أضفنا بالفعل لوحة **Password Reset Requests** داخل تبويب **Admin**:
1. انشر القواعد الجديدة من ملف `server_setup/firestore.rules` في:
   **Firebase Console → Firestore Database → Rules → Publish**.
   *(دي كمان بتحمي الصلاحيات `role` و`blocked` والدومين `@kamamanufacturing.com` من السيرفر مباشرةً!).*
2. عندما يضغط أي موظف **Forgot Password?** ولا يصله إيميل Firebase، يظهر له خياران فوراً:
   * **Request Reset from Admin** → يسجّل الطلب في لوحة الأدمن عندك مباشرةً.
   * **Email Admin (`ahmed.nasser96.ai@gmail.com`)** → يفتح إيميل جاهز موجه لحسابك.

---

## الخيار 3 (الأسرع مع IT الشركة — يضمن عدم حظر الإيميلات نهائياً)

اطلب من IT الشركة في **Microsoft 365 Defender / Exchange Admin Center**:
1. فحص **Message Trace** عن `noreply@kama-mobile-app.firebaseapp.com` (و`ahmed.nasser96.ai@gmail.com` لو فعّلت الخيار 1).
2. إضافة **Allow** في **Tenant Allow/Block Lists** للعنوان المعتمد.
3. إضافة `kama-mobile-app.firebaseapp.com` في استثناءات **Safe Links URL rewriting** حتى لا يحترق رابط إعادة التعيين قبل فتحه.
4. *(الأفضل على المدى الطويل)*: تفعيل **Microsoft Sign-In (`Entra ID / Azure AD`)** في Firebase Authentication، وقتها موظفو `@kamamanufacturing.com` يدخلون بحساب الشركة مباشرةً بدون الحاجة لبرامج باسورد إضافية أو Forgot Password أصلاً!
