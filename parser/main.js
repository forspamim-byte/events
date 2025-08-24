// parser/main.js
const fs = require("fs-extra");
const path = require("path");
const cron = require("node-cron");
const { parseTrojmiastoEvents } = require("./trojmiasto");
const { parseForumEvents } = require("./forum");
const { parseBaltyckaEvents } = require("./baltycka");

const DATA_DIR = path.join(__dirname, "..", "data");
const EVENTS_FILE = path.join(DATA_DIR, "events.json");
const LOG_FILE = path.join(DATA_DIR, "parser.log");

// Создаем папку для данных если её нет
async function ensureDataDir() {
  await fs.ensureDir(DATA_DIR);
}

// Логирование
function log(message) {
  const timestamp = new Date().toLocaleString("ru-RU");
  const logMessage = `[${timestamp}] ${message}\n`;
  console.log(logMessage.trim());
  fs.appendFileSync(LOG_FILE, logMessage);
}

// Основная функция парсинга
async function updateAllEvents() {
  log("🚀 Начинаем парсинг событий...");

  try {
    await ensureDataDir();

    // Параллельный парсинг всех источников с улучшенной обработкой ошибок
    const [trojmiastoEvents, forumEvents, baltyckaEvents] =
      await Promise.allSettled([
        parseTrojmiastoEvents(),
        parseForumEvents(),
        parseBaltyckaEvents(),
      ]).then((results) => {
        const trojmiasto =
          results[0].status === "fulfilled" ? results[0].value : [];
        const forum = results[1].status === "fulfilled" ? results[1].value : [];
        const baltycka =
          results[2].status === "fulfilled" ? results[2].value : [];

        if (results[0].status === "rejected") {
          log(
            `❌ Trojmiasto parsing error: ${results[0].reason?.message || "Unknown error"}`,
          );
        }
        if (results[1].status === "rejected") {
          log(
            `❌ Forum parsing error: ${results[1].reason?.message || "Unknown error"}`,
          );
        }
        if (results[2].status === "rejected") {
          log(
            `❌ Baltycka parsing error: ${results[2].reason?.message || "Unknown error"}`,
          );
        }

        return [trojmiasto, forum, baltycka];
      });

    log(`📊 Raw events found:`);
    log(`   - Trojmiasto.pl: ${trojmiastoEvents.length} events`);
    log(`   - Forum Gdańsk: ${forumEvents.length} events`);
    log(`   - Galeria Bałtycka: ${baltyckaEvents.length} events`);

    if (baltyckaEvents.length > 0) {
      log(`🔍 Baltycka events found:`);
      baltyckaEvents.forEach((event, i) => {
        log(`   ${i + 1}. "${event.title}" - ${event.source}`);
      });
    }

    // Объединяем все события
    const allEvents = [...trojmiastoEvents, ...forumEvents, ...baltyckaEvents];

    // Фильтруем дубликаты по названию и дате
    const uniqueEvents = removeDuplicates(allEvents);

    // Фильтруем только будущие события
    const futureEvents = filterFutureEvents(uniqueEvents);

    // Фильтруем только релевантные события
    const relevantEvents = filterRelevantEvents(futureEvents);

    log(`📊 Filtering results:`);
    log(`   - Total raw events: ${allEvents.length}`);
    log(`   - After deduplication: ${uniqueEvents.length}`);
    log(`   - Future events only: ${futureEvents.length}`);
    log(`   - Final relevant events: ${relevantEvents.length}`);

    const filteredOutCount = futureEvents.length - relevantEvents.length;
    if (filteredOutCount > 0) {
      log(`⚠️ ${filteredOutCount} events were filtered out as non-relevant`);
    }

    // Сохраняем в JSON файл только реальные события
    const eventsData = {
      events: relevantEvents,
      lastUpdate: new Date().toISOString(),
      sources: {
        trojmiasto: trojmiastoEvents.length,
        forum: forumEvents.length,
        baltycka: baltyckaEvents.length,
      },
      total: relevantEvents.length,
      filtered: {
        raw: allEvents.length,
        afterDuplicateRemoval: uniqueEvents.length,
        afterDateFilter: futureEvents.length,
        final: relevantEvents.length,
        fallbackUsed: false,
        fallbackCount: 0,
      },
    };

    await fs.writeJson(EVENTS_FILE, eventsData, { spaces: 2 });

    log(
      `✅ Parsing completed! Found ${relevantEvents.length} relevant events to display`,
    );

    if (relevantEvents.length > 0) {
      log(`📋 Final events that will be shown:`);
      relevantEvents.forEach((event, i) => {
        log(`   ${i + 1}. "${event.title}" (${event.source}) - ${event.date}`);
      });
    }

    return eventsData;
  } catch (error) {
    log(`❌ Критическая ошибка парсинга: ${error.message}`);
    throw error;
  }
}

// Удаление дубликатов
function removeDuplicates(events) {
  const seen = new Set();
  return events.filter((event) => {
    const key = `${event.title.toLowerCase()}-${event.date}-${event.location}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Фильтр будущих событий
function filterFutureEvents(events) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return events
    .filter((event) => {
      try {
        const eventDate = new Date(event.date);
        return eventDate >= today && !isNaN(eventDate.getTime());
      } catch (error) {
        log(`⚠️ Invalid date for event: ${event.title} - ${event.date}`);
        return false;
      }
    })
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

// Фильтр релевантных событий
function filterRelevantEvents(events) {
  return events.filter((event) => {
    // Исключаем слишком короткие названия
    if (!event.title || event.title.length < 5) {
      return false;
    }

    const titleLower = event.title.toLowerCase();
    const descLower = (event.description || "").toLowerCase();
    const combined = `${titleLower} ${descLower}`;

    // Исключаем информационные сообщения о работе магазинов и праздниках
    const informationalTerms = [
      "święto",
      "holiday",
      "closed",
      "zamknięte",
      "nieczynne",
      "godziny otwarcia",
      "opening hours",
      "opening times",
      "niedziela handlowa",
      "shopping sunday",
      "przerwa",
      "break",
      "wniebowzięcie",
      "assumption",
      "wielkanoc",
      "easter",
      "boże narodzenie",
      "christmas",
      "nowy rok",
      "new year",
      "wszystkich świętych",
      "all saints",
      "majówka",
      "may day",
      "konstytucji",
      "constitution day",
      "corpus christi",
      "boże ciało",
      "nie będziemy czynni",
      "będziemy zamknięci",
      "we will be closed",
      "sklep zamknięty",
      "store closed",
      "galeria zamknięta",
      "mall closed",
      "dzień wolny",
      "free day",
      "dzień ustawowo wolny",
      "handlowa",
      "commercial",
      "retail",
    ];

    // Исключаем коммерческие/рекламные сообщения
    const commercialTerms = [
      "promocja",
      "promotion",
      "okazja",
      "deal",
      "rabat",
      "discount",
      "wyprzedaż",
      "sale",
      "oferta",
      "offer",
      "cena",
      "price",
      "kup",
      "buy",
      "zakupy",
      "shopping",
      "sklep",
      "shop",
      "store",
      "centrum handlowe",
      "shopping center",
      "galeria",
      "mall",
      "pakowanie",
      "packing",
      "nowa kolekcja",
      "new collection",
      "marki",
      "brands",
      "butik",
      "boutique",
      "moda",
      "fashion",
      "ubrania",
      "clothes",
      "odzież",
      "clothing",
      "obuwie",
      "shoes",
      "buty",
      "footwear",
      "akcesoria",
      "accessories",
      "kosmetyki",
      "cosmetics",
      "perfumy",
      "perfume",
      "biżuteria",
      "jewelry",
      "zegarki",
      "watches",
      "elektronika",
      "electronics",
      "telefony",
      "phones",
      "laptopy",
      "laptops",
      "ccc",
      "reserved",
      "h&m",
      "zara",
      "media markt",
      "euro rtv agd",
      "empik",
      "sephora",
      "douglas",
    ];

    // Исключаем технические ссылки и навигационные элементы
    const technicalTerms = [
      "kontakt",
      "contact",
      "więcej informacji",
      "more info",
      "karta podarunkowa",
      "gift card",
      "zaplanuj wizytę",
      "plan visit",
      "mapa",
      "map",
      "dojazd",
      "directions",
      "parking",
      "parkowanie",
      "regulamin",
      "terms",
      "privacy",
      "prywatność",
    ];

    // Проверяем информационные термины
    const isInformational = informationalTerms.some((term) =>
      combined.includes(term),
    );

    if (isInformational) {
      log(`🔍 Filtering out informational message: ${event.title}`);
      return false;
    }

    // Проверяем коммерческие термины
    const isCommercial = commercialTerms.some((term) =>
      combined.includes(term),
    );

    if (isCommercial) {
      log(`🔍 Filtering out commercial message: ${event.title}`);
      return false;
    }

    // Проверяем технические термины
    const isTechnical = technicalTerms.some((term) => combined.includes(term));

    if (isTechnical) {
      log(`🔍 Filtering out technical term: ${event.title}`);
      return false;
    }

    // Исключаем слишком общие названия
    const tooGeneric = [
      "wydarzenia",
      "events",
      "aktualności",
      "news",
      "informacje",
      "information",
    ];
    const isGeneric = tooGeneric.some((term) => titleLower === term);

    if (isGeneric) {
      log(`🔍 Filtering out generic title: ${event.title}`);
      return false;
    }

    // Проверяем, что это действительно событие, а не просто информация
    const eventKeywords = [
      "wystawa",
      "exhibition",
      "koncert",
      "concert",
      "spektakl",
      "show",
      "warsztaty",
      "workshop",
      "spotkanie",
      "meeting",
      "prezentacja",
      "presentation",
      "wykład",
      "lecture",
      "festiwal",
      "festival",
      "pokaz",
      "performance",
      "konkurs",
      "competition",
      "turniej",
      "tournament",
      "zawody",
      "contest",
      "kino",
      "cinema",
      "film",
      "movie",
      "teatr",
      "theater",
      "muzyka",
      "music",
      "taniec",
      "dance",
      "sztuka",
      "art",
      "kultura",
      "culture",
      "galeria",
      "gallery",
      "muzeum",
      "museum",
      "oprowadzanie",
      "guided tour",
      "rodzinne",
      "family",
      "dzieci",
      "kids",
      "children",
      "zabawa",
      "fun",
      "gra",
      "game",
      "animacje",
      "animations",
      "atrakcje",
      "attractions",
      "candlelight",
      "chopin",
      "friends",
      "classical",
      "jazz",
      "rock",
      "pop",
    ];

    const hasEventKeywords = eventKeywords.some((keyword) =>
      combined.includes(keyword),
    );

    // Если нет ключевых слов событий, но название длинное и содержательное
    const isContentful =
      event.title.length > 15 &&
      !titleLower.includes("nmp") &&
      !titleLower.includes("zamknięte") &&
      !titleLower.includes("closed") &&
      !titleLower.includes("handlowa") &&
      !titleLower.includes("commercial");

    // Пропускаем событие если есть ключевые слова ИЛИ если название содержательное
    if (!hasEventKeywords && !isContentful) {
      log(`🔍 Filtering out non-event: ${event.title}`);
      return false;
    }

    return true;
  });
}

// Функция удалена - больше не используем фальшивые события

// Планировщик задач
function startScheduler() {
  log("📅 Запускаем планировщик...");

  // Каждый день в 8:00 и 20:00
  cron.schedule("0 8,20 * * *", () => {
    log("⏰ Запуск по расписанию");
    updateAllEvents();
  });

  // Каждую пятницу в 15:00 (подготовка к выходным)
  cron.schedule("0 15 * * 5", () => {
    log("📅 Специальное обновление на пятницу");
    updateAllEvents();
  });

  log("✅ Планировщик активен");
}

// API для фронтенда
function getEvents() {
  try {
    if (fs.existsSync(EVENTS_FILE)) {
      return fs.readJsonSync(EVENTS_FILE);
    }
    return { events: [], lastUpdate: null, total: 0 };
  } catch (error) {
    log(`❌ Ошибка чтения событий: ${error.message}`);
    return { events: [], lastUpdate: null, total: 0 };
  }
}

// Если запускается напрямую
if (require.main === module) {
  console.log("🎯 Gdansk Events Parser - Главный модуль");
  console.log("Выберите действие:");
  console.log("1. Разовое обновление: node main.js update");
  console.log("2. Запуск планировщика: node main.js schedule");

  const command = process.argv[2];

  if (command === "update") {
    updateAllEvents();
  } else if (command === "schedule") {
    startScheduler();
    // Первое обновление сразу
    updateAllEvents();
  } else {
    console.log("❌ Неизвестная команда. Используйте: update или schedule");
  }
}

module.exports = {
  updateAllEvents,
  getEvents,
  startScheduler,
};
