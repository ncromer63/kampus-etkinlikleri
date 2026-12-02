import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes.js";
import eventRoutes from "./routes/event.routes.js";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    student: "2416501085",
  });
});

app.use("/auth", authRoutes);
app.use("/events", eventRoutes);

// Tanımsız rotalar için standart JSON 404 yanıtı
app.use((req, res) => {
  res.status(404).json({ error: { message: "Route not found" } });
});

// Beklenmeyen hata middleware'i (4 parametreli)
app.use((err, req, res, next) => {
  console.error("[hata]", err.message);
  res.status(err.status || 500).json({ error: { message: "Sunucu hatası" } });
});

export default app;
