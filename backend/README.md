# Kampüs Etkinlikleri REST API (Sprint 10 · Kayıt, Giriş ve JWT)

Sprint 10 kapsamında Node.js, Express, MongoDB/Mongoose, `bcryptjs` ve `jsonwebtoken` ile kullanıcı kaydı, JWT tabanlı kimlik doğrulama ve etkinlik sahipliği (owner) yetkilendirmesi eklenmiş Kampüs Etkinlikleri Yönetim REST API'si.

## 🚀 Başlangıç ve Kurulum

### 1. Bağımlılıkların Yüklenmesi
```bash
npm install
```

### 2. Ortam Değişkenlerinin Yapılandırılması
`.env.example` dosyasından bir `.env` dosyası oluşturun:
```bash
cp .env.example .env
```
`.env` dosyanıza MongoDB Atlas bağlantı adresinizi ve rastgele bir `JWT_SECRET` ekleyin:
```env
PORT=3000
MONGODB_URI=mongodb+srv://<kullanici>:<sifre>@cluster.mongodb.net/kampus?retryWrites=true&w=majority
TEST_MONGODB_URI=mongodb+srv://<kullanici>:<sifre>@cluster.mongodb.net/kampus_test?retryWrites=true&w=majority
JWT_SECRET=<node -e "console.log(require('crypto').randomBytes(64).toString('hex'))">
JWT_EXPIRES_IN=1h
```
> **Not:** `JWT_SECRET` tanımlı değilse sunucu başlamaz ve hata ile durur. `npm test` yalnızca `TEST_MONGODB_URI` ile çalışır ve asıl `MONGODB_URI` veritabanına dokunmaz. `.env` dosyası repoya asla eklenmez.

### 3. Örnek Veri Yükleme (Seed)
Etkinlikleri ve kullanıcıları temizleyip 1 seed kullanıcısı (parolası bcrypt hash'li) ve ona ait 6 örnek etkinlik eklemek için:
```bash
npm run seed
```

### 4. Sunucuyu Başlatma
- **Geliştirme Modu (Hot reload - Node --watch):**
  ```bash
  npm run dev
  ```
- **Standart Başlatma:**
  ```bash
  npm start
  ```

---

## 📋 REST API Sözleşmesi

### Kimlik Doğrulama (`/auth`)

| Metot | Endpoint | Yetki | Amaç / Açıklama | İstek Gövdesi | Başarılı | Hata |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: |
| **POST** | `/auth/register` | Herkese açık | Yeni kullanıcı kaydı (parola bcrypt hash olarak saklanır) | `{ "name", "email", "password" }` | `201` | `400`, `409` |
| **POST** | `/auth/login` | Herkese açık | Giriş ve JWT token üretimi (`{ token, user }`) | `{ "email", "password" }` | `200` | `401` |
| **GET** | `/auth/me` | `Bearer <token>` | Token sahibinin kullanıcı bilgisini döndürür | - | `200` | `401` |

### Etkinlikler (`/events`) ve Sağlık (`/health`)

| Metot | Endpoint | Yetki | Amaç / Açıklama | Başarılı | Hata |
| :--- | :--- | :---: | :--- | :---: | :---: |
| **GET** | `/health` | Herkese açık | Sağlık kontrolü ve öğrenci no (`2416501085`) | `200` | — |
| **GET** | `/events` | Herkese açık | Etkinlik listesi (`?search=` ve `?category=`) | `200` | — |
| **GET** | `/events/upcoming` | Herkese açık | Yaklaşan etkinlikler (Bugün ve sonrası, tarihe göre sıralı) | `200` | — |
| **GET** | `/events/:id` | Herkese açık | MongoDB `_id` ile tek etkinlik detayı | `200` | `404` |
| **POST** | `/events` | `Bearer <token>` | Yeni etkinlik oluşturma (`owner` token'dan alınır) | `201` | `400`, `401` |
| **PATCH** | `/events/:id` | `Bearer <token>` (Sahip) | Etkinlik güncelleme (Yalnızca sahibi değiştirebilir) | `200` | `400`, `401`, `403`, `404` |
| **DELETE** | `/events/:id` | `Bearer <token>` (Sahip) | Etkinlik silme (Yalnızca sahibi silebilir, gövde yok) | `204` | `401`, `403`, `404` |

### Önemli Standartlar
- **Tarih Biçimi:** API giriş ve çıkışlarında her yerde `"GG-AA-YYYY"` (örn. `"15-10-2026"`). Veritabanında gerçek `Date` olarak saklanır.
- **Standart Hata Formatı ve 404:** Tüm hata yanıtları `{ "error": { "message": "..." } }` biçimindedir. Tanımsız API yolları `404` JSON (`Route not found`), olmayan etkinlik ID'leri `404` JSON (`Event not found`) döndürür.
- **Gizlilik ve Kullanıcı Yanıtı:** `register`, `login` (`user`) ve `/auth/me` yanıtlarında yalnızca `{ "_id", "name", "email" }` döndürülür; `passwordHash`, `password`, `__v`, `createdAt` ve `updatedAt` yanıtlara sızmaz (`toJSON` transform).
- **Sahiplik:** `POST /events` isteğinde `owner` her zaman token'daki `req.user.id` değerinden gelir; body'de gönderilen `owner` yok sayılır. `PATCH` yalnızca şemadaki düzenlenebilir alanları (`title`, `date`, `location`, `category`, `capacity`, `description`) kabul eder; `owner`, `_id`, `createdAt`, `updatedAt`, `__v`, MongoDB operatörleri (`$...`) ve noktalı alan yolları `400` ile reddedilir. Başkasının etkinliğini değiştirmeye veya silmeye çalışan kullanıcı `403` alır.

---

## 🏗️ Klasör Yapısı

```
backend/
├── src/
│   ├── config/database.js           # Mongoose bağlantı modülü
│   ├── controllers/
│   │   ├── auth.controller.js       # register, login, me
│   │   └── event.controller.js      # CRUD + sahiplik kontrolü
│   ├── data/seed-events.js          # Seed kullanıcısı + 6 örnek etkinlik
│   ├── middleware/auth.js           # Bearer JWT doğrulama middleware'i
│   ├── models/
│   │   ├── user.model.js            # User şeması (toJSON transform)
│   │   └── event.model.js           # Event şeması (+ owner ObjectId ref)
│   ├── routes/
│   │   ├── auth.routes.js           # /register, /login, /me
│   │   └── event.routes.js          # GET serbest; POST/PATCH/DELETE korumalı
│   ├── utils/date.js                # parseDate, formatDate, todayStart
│   ├── app.js                       # Express uygulaması (/health, /auth, /events)
│   ├── seed.js                      # Seed giriş noktası
│   └── server.js                    # JWT_SECRET kontrolü, DB bağlantısı ve HTTP sunucu
├── requests/
│   ├── kampus-api.json              # Sprint 9 Postman koleksiyonu
│   └── sprint10-auth-api.json       # Sprint 10 Postman/Newman koleksiyonu (31 istek)
├── .env.example
├── package.json
├── test-api.js
└── README.md
```
