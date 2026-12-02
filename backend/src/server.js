import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";

if (!process.env.JWT_SECRET) {
  console.error("[config] JWT_SECRET tanımlı değil! Sunucu başlatılamıyor.");
  process.exit(1);
}

const PORT = process.env.PORT || 3000;

try {
  await connectDatabase();
  app.listen(PORT, () => {
    console.log(`[api] http://localhost:${PORT}`);
  });
} catch (err) {
  console.error("[db] bağlantı hatası:", err.message);
  process.exit(1);
}
