import mongoose from "mongoose";
import { Event } from "../models/event.model.js";
import { todayStart } from "../utils/date.js";

const KORUNAN_ALANLAR = ["_id", "owner", "createdAt", "updatedAt", "__v"];
const DUZENLENEBILIR_ALANLAR = [
  "title",
  "date",
  "location",
  "category",
  "capacity",
  "description",
];

function notFound(res) {
  return res.status(404).json({ error: { message: "Event not found" } });
}

export async function getEvents(req, res, next) {
  try {
    const { category, search } = req.query;
    const filter = {};
    if (category) filter.category = category;
    if (search) {
      // ( * ? gibi işaretler aramayı bozmasın
      const guvenli = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.title = { $regex: guvenli, $options: "i" };
    }
    const events = await Event.find(filter).sort({ date: 1 });
    res.json(events);
  } catch (err) {
    next(err);
  }
}

export async function getUpcomingEvents(req, res, next) {
  try {
    const events = await Event
      .find({ date: { $gte: todayStart() } })
      .sort({ date: 1, time: 1 });
    res.json(events);
  } catch (err) {
    next(err);
  }
}

export async function getEventById(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const event = await Event.findById(req.params.id);
    if (!event) return notFound(res);
    res.json(event);
  } catch (err) {
    next(err);
  }
}

export async function createEvent(req, res, next) {
  try {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: { message: "Body is empty" } });
    }
    const eventData = { owner: req.user.id };
    for (const alan of DUZENLENEBILIR_ALANLAR) {
      if (Object.hasOwn(body, alan)) {
        eventData[alan] = body[alan];
      }
    }
    const event = await Event.create(eventData);
    res.status(201).json(event);
  } catch (err) {
    if (err.name === "ValidationError" || err.name === "CastError") {
      return res.status(400).json({ error: { message: err.message } });
    }
    next(err);
  }
}

export async function updateEvent(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const existing = await Event.findById(req.params.id);
    if (!existing) return notFound(res);
    if (String(existing.owner) !== String(req.user.id)) {
      return res.status(403).json({ error: { message: "Forbidden" } });
    }

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ error: { message: "Body is empty" } });
    }
    const keys = Object.keys(body);
    if (keys.length === 0) {
      return res.status(400).json({ error: { message: "Body is empty" } });
    }

    const korunan = keys.filter((k) => KORUNAN_ALANLAR.includes(k));
    if (korunan.length > 0) {
      return res.status(400).json({
        error: { message: `${korunan.join(", ")} cannot be changed` },
      });
    }

    const gecersiz = keys.filter(
      (k) =>
        k.startsWith("$") ||
        k.includes(".") ||
        !DUZENLENEBILIR_ALANLAR.includes(k)
    );
    if (gecersiz.length > 0) {
      return res.status(400).json({
        error: { message: `Invalid update field: ${gecersiz.join(", ")}` },
      });
    }

    const updateData = {};
    for (const alan of DUZENLENEBILIR_ALANLAR) {
      if (Object.hasOwn(body, alan)) {
        updateData[alan] = body[alan];
      }
    }

    const event = await Event.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      {
        returnDocument: "after", // güncellenmiş kaydı döndür
        runValidators: true, // schema kuralları burada da çalışsın
      }
    );
    if (!event) return notFound(res);
    res.json(event);
  } catch (err) {
    if (err.name === "ValidationError" || err.name === "CastError") {
      return res.status(400).json({ error: { message: err.message } });
    }
    next(err);
  }
}

export async function deleteEvent(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return notFound(res);
    const existing = await Event.findById(req.params.id);
    if (!existing) return notFound(res);
    if (String(existing.owner) !== String(req.user.id)) {
      return res.status(403).json({ error: { message: "Forbidden" } });
    }
    await Event.findByIdAndDelete(req.params.id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}
