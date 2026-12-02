import "dotenv/config";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import app from "./src/app.js";
import { Event } from "./src/models/event.model.js";
import { User } from "./src/models/user.model.js";
import { seedEvents } from "./src/data/seed-events.js";

const PORT = Number(process.env.TEST_PORT) || 3002;
const EXTERNAL_BASE_URL = process.env.TEST_BASE_URL || "";

function hasExactUserShape(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  const keys = Object.keys(obj).sort();
  return (
    keys.length === 3 &&
    keys[0] === "_id" &&
    keys[1] === "email" &&
    keys[2] === "name"
  );
}

function hasErrorFormat(obj) {
  return Boolean(
    obj &&
      typeof obj === "object" &&
      obj.error &&
      typeof obj.error.message === "string" &&
      obj.error.message.length > 0
  );
}

function parseMongoTarget(rawUri) {
  if (typeof rawUri !== "string") return null;
  const trimmed = rawUri.trim();
  const match = /^(mongodb(?:\+srv)?):\/\/(.+)$/i.exec(trimmed);
  if (!match) return null;

  const scheme = match[1].toLowerCase();
  const rest = match[2];
  const withoutQuery = rest.split("?")[0];
  const slashIdx = withoutQuery.indexOf("/");
  const authority =
    slashIdx === -1 ? withoutQuery : withoutQuery.slice(0, slashIdx);
  const rawPath = slashIdx === -1 ? "" : withoutQuery.slice(slashIdx + 1);

  const atIdx = authority.lastIndexOf("@");
  const hostPortList = (
    atIdx === -1 ? authority : authority.slice(atIdx + 1)
  ).trim();
  if (!hostPortList) return null;

  const hosts = hostPortList
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
    .map((h) => (scheme === "mongodb" ? h.replace(/:27017$/, "") : h))
    .sort();

  if (hosts.length === 0) return null;

  const dbSegment = rawPath.split("/")[0] || "";
  let dbName;
  try {
    dbName = decodeURIComponent(dbSegment).trim() || "test";
  } catch {
    return null;
  }

  return { scheme, hosts, dbName };
}

function isSameMongoDatabase(testUri, mainUri) {
  if (testUri.trim() === mainUri.trim()) return true;
  const testTarget = parseMongoTarget(testUri);
  const mainTarget = parseMongoTarget(mainUri);
  if (!testTarget || !mainTarget) return true;
  if (testTarget.dbName !== mainTarget.dbName) return false;

  const hostOverlap = testTarget.hosts.some((h) =>
    mainTarget.hosts.includes(h)
  );
  if (hostOverlap) return true;

  const baseDomain = (h) => h.split(":")[0].split(".").slice(-3).join(".");
  const testDomains = new Set(testTarget.hosts.map(baseDomain));
  return mainTarget.hosts.some((h) => testDomains.has(baseDomain(h)));
}

async function runTests() {
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri) {
    console.error(
      "❌ TEST_MONGODB_URI tanımlı değil! Asıl veritabanını korumak için test betiği MONGODB_URI değerine geri dönmez."
    );
    process.exit(1);
  }
  if (!parseMongoTarget(uri)) {
    console.error("❌ TEST_MONGODB_URI geçerli bir MongoDB bağlantı adresi değil!");
    process.exit(1);
  }
  if (
    process.env.MONGODB_URI &&
    isSameMongoDatabase(uri, process.env.MONGODB_URI)
  ) {
    console.error(
      "❌ TEST_MONGODB_URI ana uygulamanın MONGODB_URI veritabanı ile aynı! Test betiği hiçbir kayıt değiştirmeden durduruldu."
    );
    process.exit(1);
  }
  if (!process.env.JWT_SECRET) {
    console.error("❌ JWT_SECRET ortam değişkeni tanımlı değil!");
    process.exit(1);
  }

  await mongoose.connect(uri);

  let server = null;
  let baseUrl = EXTERNAL_BASE_URL;

  if (!baseUrl) {
    // Kendi test sunucumuzu başlatıyorsak seed verilerini hazırla
    await Event.deleteMany({});
    await User.deleteMany({});
    const seedHash = await bcrypt.hash(
      crypto.randomBytes(16).toString("hex"),
      10
    );
    const seedUser = await User.create({
      name: "Seed Kullanıcısı",
      email: "seed@kampus.local",
      passwordHash: seedHash,
    });
    await Event.insertMany(
      seedEvents.map((e) => ({ ...e, owner: seedUser._id }))
    );

    server = await new Promise((resolve) => {
      const s = app.listen(PORT, () => resolve(s));
    });
    baseUrl = `http://localhost:${PORT}`;
  }

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      passed++;
    } else {
      console.error(`[FAIL] ${message}`);
      failed++;
    }
  }

  const runId = Date.now();
  const emailA = `ayse.${runId}@ornek.com`;
  const emailB = `bora.${runId}@ornek.com`;

  try {
    // 1. /health ve Sprint 9 tokensız GET istekleri
    const healthRes = await fetch(`${baseUrl}/health`);
    const healthData = await healthRes.json();
    assert(
      healthRes.status === 200 &&
        healthData.status === "ok" &&
        healthData.student === "2416501085",
      "GET /health -> 200, status ok, student 2416501085"
    );

    const eventsRes = await fetch(`${baseUrl}/events`);
    const eventsData = await eventsRes.json();
    assert(
      eventsRes.status === 200 && Array.isArray(eventsData) && eventsData.length >= 6,
      `GET /events (tokensız) -> 200 (${eventsData.length} kayıt)`
    );

    const detailRes = await fetch(`${baseUrl}/events/${eventsData[0]._id}`);
    const detailData = await detailRes.json();
    assert(
      detailRes.status === 200 && detailData._id === eventsData[0]._id,
      "GET /events/:id (tokensız) -> 200"
    );

    const searchRes = await fetch(
      `${baseUrl}/events?search=${encodeURIComponent("atölye")}`
    );
    const searchData = await searchRes.json();
    assert(
      searchRes.status === 200 && searchData.length >= 1,
      "GET /events?search=atölye (tokensız) -> 200"
    );

    const catRes = await fetch(
      `${baseUrl}/events?category=${encodeURIComponent("Atölye")}`
    );
    const catData = await catRes.json();
    assert(
      catRes.status === 200 &&
        catData.length >= 1 &&
        catData.every((e) => e.category === "Atölye"),
      "GET /events?category=Atölye (tokensız) -> 200"
    );

    const upcomingRes = await fetch(`${baseUrl}/events/upcoming`);
    const upcomingData = await upcomingRes.json();
    assert(
      upcomingRes.status === 200 && upcomingData.length < eventsData.length,
      "GET /events/upcoming (tokensız) -> 200 ve geçmiş etkinlikleri eliyor"
    );

    const unknownRouteRes = await fetch(`${baseUrl}/auth/olmayan-rota`);
    const unknownRouteType = unknownRouteRes.headers.get("content-type") || "";
    const unknownRouteData = await unknownRouteRes.json();
    assert(
      unknownRouteRes.status === 404 &&
        unknownRouteType.includes("application/json") &&
        unknownRouteData?.error?.message === "Route not found",
      'GET /auth/olmayan-rota -> 404 JSON { error: { message: "Route not found" } }'
    );

    const missingEventId = new mongoose.Types.ObjectId().toString();
    const missingEventRes = await fetch(`${baseUrl}/events/${missingEventId}`);
    const missingEventType = missingEventRes.headers.get("content-type") || "";
    const missingEventData = await missingEventRes.json();
    assert(
      missingEventRes.status === 404 &&
        missingEventType.includes("application/json") &&
        missingEventData?.error?.message === "Event not found",
      'GET /events/<gecerli-olmayan-id> -> 404 JSON { error: { message: "Event not found" } }'
    );

    // 2. Kayıt (register): 201, exact { _id, name, email }, 400 eksik/kısa, 409 duplicate
    const regMissingRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Eksik" }),
    });
    const regMissingData = await regMissingRes.json();
    assert(
      regMissingRes.status === 400 && hasErrorFormat(regMissingData),
      "POST /auth/register eksik alan -> 400 + error.message"
    );

    const regShortRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Kısa",
        email: `kisa.${runId}@ornek.com`,
        password: "12345",
      }),
    });
    const regShortData = await regShortRes.json();
    assert(
      regShortRes.status === 400 && hasErrorFormat(regShortData),
      "POST /auth/register 6 karakterden kısa parola -> 400 + error.message"
    );

    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ayşe",
        email: emailA.toUpperCase(),
        password: "gizli123",
      }),
    });
    const userA = await regARes.json();
    assert(regARes.status === 201, "POST /auth/register kullanıcı A -> 201");
    assert(
      hasExactUserShape(userA) && userA.email === emailA,
      "POST /auth/register yanıtı yalnızca { _id, name, email } içeriyor"
    );

    // MongoDB'de düz parola yok, passwordHash bcrypt ile doğrulanıyor, timestamps DB'de var
    const rawUserA = await User.collection.findOne({
      _id: new mongoose.Types.ObjectId(userA._id),
    });
    assert(
      rawUserA && !("password" in rawUserA),
      "MongoDB'de düz password alanı yok"
    );
    assert(
      typeof rawUserA?.passwordHash === "string" &&
        rawUserA.passwordHash.startsWith("$2") &&
        (await bcrypt.compare("gizli123", rawUserA.passwordHash)),
      "MongoDB'de passwordHash bcrypt.compare ile doğru parolayı doğruluyor"
    );
    assert(
      Boolean(rawUserA?.createdAt && rawUserA?.updatedAt),
      "MongoDB'de createdAt ve updatedAt saklanıyor"
    );

    const regDupRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Ayşe Tekrar",
        email: emailA,
        password: "gizli123",
      }),
    });
    const regDupData = await regDupRes.json();
    assert(
      regDupRes.status === 409 && hasErrorFormat(regDupData),
      "POST /auth/register aynı e-posta -> 409 + error.message"
    );

    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Bora",
        email: emailB,
        password: "gizli456",
      }),
    });
    const userB = await regBRes.json();
    assert(
      regBRes.status === 201 && hasExactUserShape(userB),
      "POST /auth/register kullanıcı B -> 201 ve yalnızca { _id, name, email }"
    );

    // 3. Giriş (login): 401 aynı mesaj, 200 { token, user: { _id, name, email } }
    const loginWrongPassRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password: "yanlis" }),
    });
    const loginWrongPassData = await loginWrongPassRes.json();

    const loginUnknownRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: `yok.${runId}@ornek.com`,
        password: "yanlis",
      }),
    });
    const loginUnknownData = await loginUnknownRes.json();

    assert(
      loginWrongPassRes.status === 401 &&
        loginUnknownRes.status === 401 &&
        hasErrorFormat(loginWrongPassData) &&
        hasErrorFormat(loginUnknownData) &&
        loginWrongPassData.error.message === loginUnknownData.error.message,
      "Yanlış parola ve kayıtsız e-posta aynı mesajla 401 döndürüyor"
    );

    const loginARes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailA, password: "gizli123" }),
    });
    const loginAData = await loginARes.json();
    const loginAKeys = Object.keys(loginAData).sort();
    assert(
      loginARes.status === 200 &&
        loginAKeys.length === 2 &&
        loginAKeys[0] === "token" &&
        loginAKeys[1] === "user" &&
        typeof loginAData.token === "string" &&
        hasExactUserShape(loginAData.user) &&
        loginAData.user._id === userA._id,
      "POST /auth/login A -> 200 { token, user: { _id, name, email } }"
    );
    const decodedA = jwt.verify(loginAData.token, process.env.JWT_SECRET);
    assert(decodedA.sub === userA._id, "JWT sub claim kullanıcı A'nın _id'si");

    const loginBRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailB, password: "gizli456" }),
    });
    const loginBData = await loginBRes.json();
    assert(
      loginBRes.status === 200 &&
        typeof loginBData.token === "string" &&
        hasExactUserShape(loginBData.user),
      "POST /auth/login B -> 200 { token, user }"
    );

    // 4. GET /auth/me ve middleware kontrolleri
    const meOkRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${loginAData.token}` },
    });
    const meOkData = await meOkRes.json();
    assert(
      meOkRes.status === 200 &&
        hasExactUserShape(meOkData) &&
        meOkData._id === userA._id,
      "GET /auth/me geçerli token -> 200 ve yalnızca { _id, name, email }"
    );

    const meNoTokenRes = await fetch(`${baseUrl}/auth/me`);
    assert(
      meNoTokenRes.status === 401 && hasErrorFormat(await meNoTokenRes.json()),
      "GET /auth/me token olmadan -> 401"
    );

    const meNoBearerRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: loginAData.token },
    });
    assert(
      meNoBearerRes.status === 401 && hasErrorFormat(await meNoBearerRes.json()),
      "GET /auth/me Bearer öneki olmadan -> 401"
    );

    const tamperedToken = `${loginAData.token.slice(0, -1)}${
      loginAData.token.endsWith("a") ? "b" : "a"
    }`;
    const meTamperedRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${tamperedToken}` },
    });
    assert(
      meTamperedRes.status === 401 && hasErrorFormat(await meTamperedRes.json()),
      "GET /auth/me bozuk token -> 401"
    );

    const otherSecretToken = jwt.sign(
      { sub: userA._id },
      "completely-different-secret-key",
      { expiresIn: "1h" }
    );
    const meOtherSecretRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${otherSecretToken}` },
    });
    assert(
      meOtherSecretRes.status === 401 &&
        hasErrorFormat(await meOtherSecretRes.json()),
      "GET /auth/me başka anahtarla imzalanmış token -> 401"
    );

    const expiredToken = jwt.sign(
      { sub: userA._id },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const meExpiredRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert(
      meExpiredRes.status === 401 && hasErrorFormat(await meExpiredRes.json()),
      "GET /auth/me süresi dolmuş token -> 401"
    );

    // 5. Token olmadan POST, PATCH, DELETE -> 401
    const postNoAuthRes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Yetkisiz Etkinlik",
        date: "20-12-2026",
        location: "A Blok",
        category: "Yazılım",
      }),
    });
    assert(
      postNoAuthRes.status === 401 && hasErrorFormat(await postNoAuthRes.json()),
      "POST /events tokensız -> 401"
    );

    const patchNoAuthRes = await fetch(`${baseUrl}/events/${eventsData[0]._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ capacity: 99 }),
    });
    assert(
      patchNoAuthRes.status === 401 &&
        hasErrorFormat(await patchNoAuthRes.json()),
      "PATCH /events/:id tokensız -> 401"
    );

    const deleteNoAuthRes = await fetch(`${baseUrl}/events/${eventsData[0]._id}`, {
      method: "DELETE",
    });
    assert(
      deleteNoAuthRes.status === 401 &&
        hasErrorFormat(await deleteNoAuthRes.json()),
      "DELETE /events/:id tokensız -> 401"
    );

    // 6. A etkinlik oluştururken body'ye B'yi owner yazsa bile owner = A
    const createByARes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginAData.token}`,
      },
      body: JSON.stringify({
        title: "Ayşe'nin Etkinliği",
        date: "20-12-2026",
        location: "A Blok",
        category: "Yazılım",
        capacity: 40,
        owner: userB._id,
      }),
    });
    const eventA = await createByARes.json();
    assert(
      createByARes.status === 201 && eventA.owner === userA._id,
      "POST /events body.owner=B yok sayılır ve owner=A kaydedilir"
    );

    // 7. PATCH korumalı alan, $set operatörü, noktalı yol ve bilinmeyen alan reddi + DB owner değişmedi
    const patchProtectedBodies = [
      { label: "owner", payload: { owner: userB._id } },
      { label: "_id", payload: { _id: new mongoose.Types.ObjectId().toString() } },
      { label: "createdAt", payload: { createdAt: "2020-01-01T00:00:00.000Z" } },
      { label: "updatedAt", payload: { updatedAt: "2020-01-01T00:00:00.000Z" } },
      { label: "__v", payload: { __v: 99 } },
      { label: "$set operator", payload: { $set: { owner: userB._id } } },
      { label: "dotted path", payload: { "owner.id": userB._id } },
      { label: "disallowed field", payload: { unknownField: "test" } },
    ];

    for (const item of patchProtectedBodies) {
      const r = await fetch(`${baseUrl}/events/${eventA._id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginAData.token}`,
        },
        body: JSON.stringify(item.payload),
      });
      const data = await r.json();
      assert(
        r.status === 400 && hasErrorFormat(data),
        `PATCH /events/:id (${item.label}) -> 400 + error.message`
      );
    }

    const dbEventAfterBlockedPatches = await Event.findById(eventA._id);
    assert(
      String(dbEventAfterBlockedPatches.owner) === userA._id,
      "Başarısız PATCH denemeleri sonrası DB'deki owner hâlâ A"
    );

    // 8. B kullanıcısı A'nın etkinliğini güncelleyemez veya silemez -> 403 ve kayıt değişmez
    const patchByBRes = await fetch(`${baseUrl}/events/${eventA._id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBData.token}`,
      },
      body: JSON.stringify({ title: "B Tarafından Değiştirildi" }),
    });
    assert(
      patchByBRes.status === 403 && hasErrorFormat(await patchByBRes.json()),
      "PATCH /events/:id (B -> A'nın etkinliği) -> 403"
    );

    const deleteByBRes = await fetch(`${baseUrl}/events/${eventA._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${loginBData.token}` },
    });
    assert(
      deleteByBRes.status === 403 && hasErrorFormat(await deleteByBRes.json()),
      "DELETE /events/:id (B -> A'nın etkinliği) -> 403"
    );

    const dbEventAfterB = await Event.findById(eventA._id);
    assert(
      dbEventAfterB &&
        dbEventAfterB.title === "Ayşe'nin Etkinliği" &&
        String(dbEventAfterB.owner) === userA._id,
      "B'nin 403 alan istekleri sonrası etkinlik DB'de değişmeden duruyor"
    );

    // 9. A kendi etkinliğini günceller (200) ve siler (204, boş gövde), sonra GET -> 404
    const patchByARes = await fetch(`${baseUrl}/events/${eventA._id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginAData.token}`,
      },
      body: JSON.stringify({ capacity: 75, title: "Ayşe Güncellenmiş Etkinlik" }),
    });
    const updatedEventA = await patchByARes.json();
    assert(
      patchByARes.status === 200 &&
        updatedEventA.capacity === 75 &&
        updatedEventA.title === "Ayşe Güncellenmiş Etkinlik" &&
        updatedEventA.owner === userA._id,
      "PATCH /events/:id (sahibi A) -> 200 güncel kayıt"
    );

    const deleteByARes = await fetch(`${baseUrl}/events/${eventA._id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${loginAData.token}` },
    });
    const deleteBodyText = await deleteByARes.text();
    assert(
      deleteByARes.status === 204 && deleteBodyText === "",
      "DELETE /events/:id (sahibi A) -> 204 boş gövde"
    );

    const getDeletedRes = await fetch(`${baseUrl}/events/${eventA._id}`);
    assert(
      getDeletedRes.status === 404 && hasErrorFormat(await getDeletedRes.json()),
      "Silinen etkinlik tekrar GET ile sorgulandığında -> 404"
    );
  } catch (err) {
    console.error("Test execution error:", err);
    failed++;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    console.log(`\n========================================`);
    console.log(`Test Sonuçları: ${passed} Başarılı, ${failed} Başarısız`);
    console.log(`========================================\n`);
    if (failed > 0) process.exit(1);
  }
}

runTests();
