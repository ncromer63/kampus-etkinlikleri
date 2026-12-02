# Kampüs Etkinlikleri — Sprint 10 (Kayıt, Giriş ve JWT)

https://kampus-etkinlikleri-seven.vercel.app/

Bu depo, Üniversite Kampüs Etkinlikleri web uygulamasının **Sprint 1–10** aşamalarını içerir.
- **`frontend/`:** React + Vite + TypeScript ile geliştirilen kullanıcı arayüzü (`localhost:5173`).
- **`backend/`:** Node.js + Express + MongoDB/Mongoose + `bcryptjs` + `jsonwebtoken` ile kullanıcı kaydı, JWT kimlik doğrulama ve etkinlik sahipliği (`owner`) yetkilendirmesi sunan REST API sunucusu (`localhost:3000`).

---

## 🌐 Yayın ve Canlı Bağlantılar
- **Vercel Canlı Link (Frontend):** [https://kampus-etkinlikleri-seven.vercel.app/](https://kampus-etkinlikleri-seven.vercel.app/)
- **GitHub Deposu (Public):** [https://github.com/ncromer63/kampus-etkinlikleri](https://github.com/ncromer63/kampus-etkinlikleri)

---

## 🚀 Yerel Kurulum ve Çalıştırma

### Backend API Sunucusu (Port 3000)
```bash
# Backend dizinine geçin
cd backend

# Bağımlılıkları kurun
npm install

# .env dosyasını oluşturun (.env.example üzerinden) ve MONGODB_URI + JWT_SECRET ekleyin
cp .env.example .env

# Örnek veritabanı tohumlamasını (seed) çalıştırın (1 seed kullanıcısı + 6 etkinlik)
npm run seed

# Geliştirme modunda başlatın (watch modu aktiftir)
npm run dev

# Otomatik API test paketini ayrı bir TEST_MONGODB_URI ile çalıştırın
TEST_MONGODB_URI=... npm test
```
Sunucu adresi: `http://localhost:3000`

> **Güvenlik Notu:** `JWT_SECRET` ortam değişkeni tanımlı değilse sunucu başlamaz ve hata ile durur. `npm test` yalnızca `TEST_MONGODB_URI` ile çalışır ve ana `MONGODB_URI` veritabanına dokunmaz. `.env` dosyası repoda ve git geçmişinde bulunmaz; kodda yedek secret yoktur.

---

## 📋 REST API Sözleşmesi

### Kimlik Doğrulama (`/auth`)

| Yöntem | Endpoint | Yetki | Amaç / Açıklama | İstek Gövdesi | Başarılı | Hata |
|:---:|---|:---:|---|---|:---:|:---:|
| **POST** | `/auth/register` | Herkese açık | Yeni kullanıcı kaydı (parola bcrypt hash olarak saklanır) | `{ "name", "email", "password" }` | `201` | `400, 409` |
| **POST** | `/auth/login` | Herkese açık | Giriş ve JWT üretimi (`{ token, user }`) | `{ "email", "password" }` | `200` | `401` |
| **GET** | `/auth/me` | `Bearer <token>` | Token sahibini döndürür | - | `200` | `401` |

### Etkinlikler (`/events`) ve Sağlık (`/health`)

| Yöntem | Endpoint | Yetki | Amaç / Açıklama | İstek Gövdesi / Query | Başarılı | Hata |
|:---:|---|:---:|---|---|:---:|:---:|
| **GET** | `/health` | Herkese açık | Sağlık kontrolü ve öğrenci no (`2416501085`) | - | `200` | — |
| **GET** | `/events` | Herkese açık | Etkinlik listesi (Arama ve kategori filtreli) | Query: `?search=atölye&category=Yazılım` | `200` | — |
| **GET** | `/events/upcoming` | Herkese açık | Yaklaşan etkinlikler (Bugün ve sonrası, tarihe göre sıralı) | - | `200` | — |
| **GET** | `/events/:id` | Herkese açık | MongoDB `_id` ile tek etkinlik detayı | - | `200` | `404` |
| **POST** | `/events` | `Bearer <token>` | Yeni etkinlik kaydı (`owner` token'dan alınır) | JSON (`title`\*, `date`\*, `location`\*, `category`\*, `capacity`, `description`) | `201` | `400, 401` |
| **PATCH** | `/events/:id` | `Bearer <token>` (Sahip) | Etkinlik bilgilerini kısmi güncelleme | JSON (güncellenecek alanlar) | `200` | `400, 401, 403, 404` |
| **DELETE** | `/events/:id` | `Bearer <token>` (Sahip) | Etkinliği silme (Başarılı silmede gövde yok) | - | `204` | `401, 403, 404` |

### Önemli Kurallar
- **Tarih Formatı:** Her yerde `"GG-AA-YYYY"` (örn: `"15-10-2026"`).
- **Hata Formatı:** `{ "error": { "message": "..." } }`
- **Gizlilik ve Kullanıcı Yanıtı:** `register`, `login` (`user`) ve `/auth/me` yanıtlarında yalnızca `{ "_id", "name", "email" }` döndürülür; `passwordHash`, `password`, `__v`, `createdAt` ve `updatedAt` yanıtlara sızmaz (`toJSON` transform).
- **Sahiplik (`owner`):** `POST /events` isteğinde `owner` yalnızca token'dan (`req.user.id`) alınır; body'deki `owner` yok sayılır. Başkasının etkinliğini değiştirmeye veya silmeye çalışan kullanıcı `403` alır. `PATCH` yalnızca düzenlenebilir alanları (`title`, `date`, `location`, `category`, `capacity`, `description`) kabul eder; `owner`, `_id`, `createdAt`, `updatedAt`, `__v`, MongoDB operatörleri (`$...`) ve noktalı alan yolları `400` ile reddedilir.
- **Geçersiz / Olmayan ID ve Tanımsız Rotalar:** Olmayan/geçersiz etkinlik ID'leri `404` JSON (`{ "error": { "message": "Event not found" } }`), tanımsız API yolları `404` JSON (`{ "error": { "message": "Route not found" } }`) döndürür.

---

## 📂 Depo Klasör Yapısı

```text
kampus-etkinlikleri/
├── frontend/                              # React + Vite Arayüzü
├── backend/                               # Node.js + Express + MongoDB/Mongoose + JWT REST API
│   ├── src/
│   │   ├── app.js                         # Express app (/health, /auth, /events) ve hata middleware'i
│   │   ├── server.js                      # JWT_SECRET kontrolü, DB bağlantısı ve HTTP dinleme
│   │   ├── seed.js                        # Seed giriş noktası
│   │   ├── config/database.js             # MongoDB bağlantı modülü
│   │   ├── middleware/auth.js             # Bearer JWT doğrulama middleware'i
│   │   ├── models/
│   │   │   ├── user.model.js              # User Schema (unique/lowercase email, toJSON transform)
│   │   │   └── event.model.js             # Event Schema (+ owner ObjectId ref, Date set/get)
│   │   ├── controllers/
│   │   │   ├── auth.controller.js         # register, login, me
│   │   │   └── event.controller.js        # CRUD + sahiplik (403) kontrolleri
│   │   ├── routes/
│   │   │   ├── auth.routes.js             # /register, /login, /me
│   │   │   └── event.routes.js            # GET serbest; POST/PATCH/DELETE korumalı
│   │   ├── data/seed-events.js            # Seed kullanıcısı + 6 örnek etkinlik
│   │   └── utils/date.js                  # parseDate, formatDate, todayStart yardımcıları
│   ├── requests/
│   │   ├── kampus-api.json                # Sprint 9 Postman koleksiyonu
│   │   └── sprint10-auth-api.json         # Sprint 10 Postman/Newman koleksiyonu (31 istek)
│   ├── .env.example                       # Örnek ortam değişkenleri (PORT, MONGODB_URI, TEST_MONGODB_URI, JWT_SECRET, JWT_EXPIRES_IN)
│   ├── .gitignore                         # node_modules ve .env engellemesi
│   ├── package.json
│   ├── test-api.js                        # Sprint 9 + Sprint 10 otomatik test paketi
│   └── README.md                          # Backend sözleşme kılavuzu
└── README.md                              # Ana proje kılavuzu
```

---

## 👨‍💻 Öğrenci Bilgileri
- **Ad Soyad:** Ömer Nacar
- **Öğrenci No:** 2416501085
- **Sprint:** `Sprint 10 · Kayıt, Giriş ve JWT`
