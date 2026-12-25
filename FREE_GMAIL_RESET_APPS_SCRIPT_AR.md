# تشغيل Forgot Password مجاناً 100% (بدون كارت + بدون Blaze + بدون IT)

النسخة **`v3.2.0`** بترجع **باسورد خاص لكل موظف** لحماية بيانات كل مستخدم، ومعاها **حلّين مع بعض** عشان مشكلة `Microsoft 365`:

1. **إيميل استرداد شخصي (`Personal Recovery Email` مثل Gmail):**
   * اختياري وقت التسجيل (أو من زرار الحساب `👤` جوه البرنامج).
   * لو الموظف ضاف جيميل شخصي، رابط إعادة تعيين الباسورد بيوصل على **الجيميل بتاعه في ثانيتين** بعيداً عن حظر Microsoft 365 تماماً!
2. **إرسال أوتوماتيك مجاني من `ahmed.nasser96.ai@gmail.com` عبر Google Apps Script:**
   * مجاني 100% (100 إيميل يومياً)، **بدون كارت فيزا، بدون Blaze، بدون Node.js، بدون IT الشركة!**
   * بيولّد رابط Reset الحقيقي من Firebase ويبعته مباشرة من `ahmed.nasser96.ai@gmail.com`.

---

## خطوات التفعيل (5 دقائق مرة واحدة — من المتصفح!)

### الخطوة 1️⃣: نزّل مفتاح الخدمة من Firebase (مجاني بدون كارت)
1. افتح [console.firebase.google.com](https://console.firebase.google.com) ← مشروع **`kama-mobile-app`**.
2. اضغط علامة الترس **`⚙️`** فوق على الشمال ← **`Project settings`**.
3. اختار تبويب **`Service accounts`**.
4. اضغط الزرار الأزرق **`Generate new private key`** ← ثم **`Generate key`**.
5. هينزل ملف **`.json`** على جهازك — **ده مفتاح سري جداً! متبعتهوش في شات ومتحطهوش على GitHub أبداً!**

---

### الخطوة 2️⃣: اعمل السكربت المجاني على Google Apps Script
1. افتح [script.google.com](https://script.google.com) بحساب **`ahmed.nasser96.ai@gmail.com`**.
2. اضغط **`New project`** (مشروع جديد).
3. امسح الكود اللي مكتوب في `Code.gs`، وانسخ جواه كامل ملف **`server_setup/apps-script-reset.gs`** ← اضغط حفظ (`Ctrl+S`).
4. من القائمة على الشمال اضغط **`Project Settings`** (علامة الترس ⚙️).
5. انزل تحت عند **`Script Properties`** ← اضغط **`Add script property`**:
   * **Property:** اكتب بالظبط: `FIREBASE_SERVICE_ACCOUNT`
   * **Value:** افتح ملف الـ `.json` اللي نزلته في الخطوة 1 بـ Notepad، انسخ **كل اللي جواه** والصقه هنا ← اضغط **`Save script properties`**.

---

### الخطوة 3️⃣: جرّب وانشر الرابط
1. ارجع لصفحة **`Editor`** (`</>`).
2. فوق اختار الدالة **`testSetup`** ← اضغط **`Run`** ← وافق على الصلاحيات (**Advanced → Go to ... → Allow**).
   * لو طلع تحت `OAuth2 Token OK!` يبقى شغال 100%!
3. فوق على اليمين اضغط **`Deploy`** ← **`New deployment`**:
   * اضغط علامة الترس جنب *Select type* ← اختار **`Web app`**.
   * **Execute as:** اختار **`Me (ahmed.nasser96.ai@gmail.com)`**.
   * **Who has access:** اختار **`Anyone`**.
   * اضغط **`Deploy`**.
4. هيظهرلك رابط **`Web app URL`** بيبدأ بـ `https://script.google.com/macros/s/.../exec` ← انسخه!

---

### الخطوة 4️⃣: حط الرابط جوه `firebase-auth.js`
في ملف **`firebase-auth.js`** (سطر 46)، الصق الرابط هنا:
```js
export const CUSTOM_RESET_WEBHOOK_URL = 'https://script.google.com/macros/s/....../exec';
```
وارفع `firebase-auth.js` على GitHub (`Mobile-APP`) — وخلاص كده!

*(وبنفس الوقت: امسح ملف الـ `.json` من جهازك لو مش محتاجه، لأنه محفوظ خلاص بأمان جوه Google Script Properties!)*

---

## الخطوة 5️⃣ (في Firebase Console): حدّث قواعد الأمان
* تأكد إن **`Email/Password`** و **`Google`** مفعّلين في **Authentication → Sign-in method** *(مش محتاج `Anonymous` خلاص!)*.
* في **Firestore Database → Rules**: الصق محتوى **`server_setup/firestore.rules`** واضغط **`Publish`**.

---

## ملحوظة صريحة عن Microsoft 365
* الموظف اللي ضاف **إيميل استرداد شخصي (Gmail)** هيوصله الرابط فوراً 100% ومفيش أي فلتر شركة هيوقفه.
* الموظف اللي **مضفش** إيميل استرداد شخصي هيوصله الرابط على `@kamamanufacturing.com` لكن مبعوت من **`ahmed.nasser96.ai@gmail.com`** (بتوقيع Gmail رسمي بدل `firebaseapp.com`). لو Microsoft 365 حجزه برضه عند موظف، يقدر يعلّمه `Not Junk` أو يضيف جيميل شخصي من زرار **`👤`** جوه التطبيق.
