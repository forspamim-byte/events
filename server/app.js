// server/app.js
const express = require("express");
const cors = require("cors");
const path = require("path");
const { getEvents, updateAllEvents } = require("../parser/main");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Служим статические файлы из frontend/build
app.use(express.static(path.join(__dirname, "..", "frontend", "build")));

// API маршруты
app.get("/api/events", (req, res) => {
  try {
    const city = req.query.city;
    console.log(
      `📊 Запрос на получение событий${city ? ` для города: ${city}` : ""}`,
    );
    const data = getEvents();

    let filteredEvents = data.events || [];

    // Фильтрация по городу если указан
    if (city) {
      const cityLower = city.toLowerCase();
      filteredEvents = filteredEvents.filter((event) => {
        const locationLower = (event.location || "").toLowerCase();
        const variations = getCityVariations(cityLower);
        return (
          locationLower.includes(cityLower) ||
          variations.some((variation) => locationLower.includes(variation))
        );
      });
    }

    const filteredData = {
      ...data,
      events: filteredEvents,
      total: filteredEvents.length,
      filtered: {
        ...data.filtered,
        byCity: city || null,
        finalCount: filteredEvents.length,
      },
    };

    console.log(`📊 Отправляем ${filteredData.events?.length || 0} событий`);
    res.json(filteredData);
  } catch (error) {
    console.error("❌ Ошибка при получении событий:", error);
    res.status(500).json({
      error: error.message,
      events: [],
      total: 0,
      lastUpdate: null,
    });
  }
});

app.post("/api/refresh", async (req, res) => {
  try {
    console.log("🔄 Запрос на обновление данных");
    const data = await updateAllEvents();
    console.log(`✅ Обновление завершено: ${data.total} событий`);
    res.json({ success: true, data });
  } catch (error) {
    console.error("❌ Ошибка при обновлении:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Экспорт событий в ICS формате
app.get("/api/events/export.ics", (req, res) => {
  try {
    console.log("📅 Запрос на экспорт событий в ICS");
    const data = getEvents();
    const events = data.events || [];

    if (events.length === 0) {
      return res.status(404).send("No events available for export");
    }

    const icsContent = generateICS(events);

    res.setHeader("Content-Type", "text/calendar;charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="gdansk-events-${new Date().toISOString().split("T")[0]}.ics"`,
    );
    res.send(icsContent);

    console.log(`📅 Экспортировано ${events.length} событий в ICS формате`);
  } catch (error) {
    console.error("❌ Ошибка при экспорте ICS:", error);
    res.status(500).json({
      error: "Failed to export events",
      message: error.message,
    });
  }
});

// Экспорт одного события в ICS формате
app.get("/api/events/:id/export.ics", (req, res) => {
  try {
    const eventId = req.params.id;
    console.log(`📅 Запрос на экспорт события ${eventId} в ICS`);

    const data = getEvents();
    const event = data.events?.find((e) => e.id === eventId);

    if (!event) {
      return res.status(404).send("Event not found");
    }

    const icsContent = generateICS([event]);

    res.setHeader("Content-Type", "text/calendar;charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="gdansk-event-${eventId}.ics"`,
    );
    res.send(icsContent);

    console.log(`📅 Экспортировано событие ${event.title} в ICS формате`);
  } catch (error) {
    console.error("❌ Ошибка при экспорте события:", error);
    res.status(500).json({
      error: "Failed to export event",
      message: error.message,
    });
  }
});

// API для получения списка доступных городов
app.get("/api/cities", (req, res) => {
  try {
    const data = getEvents();
    const cities = new Set();

    (data.events || []).forEach((event) => {
      if (event.location) {
        const location = event.location.toLowerCase();
        if (location.includes("gdańsk") || location.includes("gdansk")) {
          cities.add("Gdańsk");
        }
        if (location.includes("gdynia")) {
          cities.add("Gdynia");
        }
        if (location.includes("sopot")) {
          cities.add("Sopot");
        }
      }
    });

    res.json({
      cities: Array.from(cities).sort(),
      total: cities.size,
    });
  } catch (error) {
    console.error("❌ Ошибка при получении городов:", error);
    res.status(500).json({
      error: error.message,
      cities: [],
      total: 0,
    });
  }
});

// Статус API
app.get("/api/status", (req, res) => {
  res.json({
    status: "running",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

// Функция для получения вариаций названий городов
function getCityVariations(city) {
  const variations = {
    gdansk: ["gdańsk", "gdansk"],
    gdańsk: ["gdansk", "gdańsk"],
    gdynia: ["gdynia"],
    sopot: ["sopot"],
  };

  return variations[city] || [city];
}

// Функция генерации ICS контента
function generateICS(events) {
  let icsContent = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Gdansk Events Parser//Events Calendar//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
X-WR-CALNAME:Gdansk Weekend Events
X-WR-TIMEZONE:Europe/Warsaw
X-WR-CALDESC:Free weekend events in Gdansk, Gdynia, and Sopot
BEGIN:VTIMEZONE
TZID:Europe/Warsaw
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:20230326T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:20231029T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE
`;

  events.forEach((event) => {
    const eventDate = new Date(event.date + "T10:00:00+02:00");
    const endDate = new Date(event.date + "T18:00:00+02:00");

    // Format dates for local timezone
    const startDateTime = formatICSDateLocal(eventDate);
    const endDateTime = formatICSDateLocal(endDate);
    const createdDate = formatICSDate(new Date());

    // Create unique UID
    const uid = `${event.id}@gdansk-events-parser.com`;

    // Clean and escape text for ICS
    const summary = escapeICSText(event.title);
    let description = escapeICSText(
      event.description || "Free weekend event in Tricity area",
    );
    if (event.isFallback) {
      description +=
        "\\n\\nNote: This is a suggested event. Please verify details on the official website.";
    }
    const location = escapeICSText(event.location);
    const url = event.url || "";

    icsContent += `BEGIN:VEVENT
UID:${uid}
DTSTAMP:${createdDate}
DTSTART;TZID=Europe/Warsaw:${startDateTime}
DTEND;TZID=Europe/Warsaw:${endDateTime}
SUMMARY:${summary}
DESCRIPTION:${description}${url ? "\\n\\nMore info: " + url : ""}\\n\\nSource: ${event.source}
LOCATION:${location}
STATUS:CONFIRMED
TRANSP:OPAQUE
CATEGORIES:Culture,Events,Free,Weekend,Gdansk,Tricity
X-MICROSOFT-CDO-IMPORTANCE:1
BEGIN:VALARM
TRIGGER:-PT1H
ACTION:DISPLAY
DESCRIPTION:Reminder: ${summary} starts in 1 hour
END:VALARM
END:VEVENT
`;
  });

  icsContent += "END:VCALENDAR";
  return icsContent;
}

function formatICSDate(date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

function formatICSDateLocal(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}${month}${day}T${hours}${minutes}${seconds}`;
}

function escapeICSText(text) {
  if (!text) return "";
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "")
    .substring(0, 200); // Limit length for compatibility
}

// Catch all handler: отправляем index.html для всех остальных маршрутов
app.get("*", (req, res) => {
  console.log(`📄 Запрос на маршрут: ${req.url}`);
  res.sendFile(path.join(__dirname, "..", "frontend", "build", "index.html"));
});

// Обработчик ошибок
app.use((err, req, res, next) => {
  console.error("❌ Ошибка сервера:", err);
  res.status(500).json({
    error: "Внутренняя ошибка сервера",
    message: err.message,
  });
});

app.listen(PORT, () => {
  console.log(`🚀 Сервер запущен на http://localhost:${PORT}`);
  console.log(`📊 API доступно на:`);
  console.log(`   - GET  http://localhost:${PORT}/api/events?city=gdansk`);
  console.log(`   - GET  http://localhost:${PORT}/api/cities`);
  console.log(`   - POST http://localhost:${PORT}/api/refresh`);
  console.log(`   - GET  http://localhost:${PORT}/api/status`);
  console.log(`   - GET  http://localhost:${PORT}/api/events/export.ics`);
  console.log(`   - GET  http://localhost:${PORT}/api/events/:id/export.ics`);
  console.log(`🌐 Веб-интерфейс доступен на http://localhost:${PORT}`);

  // Проверяем наличие данных при запуске
  try {
    const data = getEvents();
    console.log(`📈 При запуске найдено ${data.events?.length || 0} событий`);
    if (!data.events || data.events.length === 0) {
      console.log(
        '⚠️ Нет событий в базе. Запустите "npm run parse" для загрузки данных',
      );
    }
  } catch (error) {
    console.log("⚠️ Ошибка при проверке данных:", error.message);
  }
});

module.exports = app;
