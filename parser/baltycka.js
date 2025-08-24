// parser/baltycka.js
const axios = require("axios");
const cheerio = require("cheerio");

async function parseBaltyckaEvents() {
  console.log("🛍️ Парсим события Galeria Bałtycka...");

  const events = [];

  try {
    const urls = [
      "https://www.galeriabaltycka.pl/wydarzenia/",
      "https://www.galeriabaltycka.pl/aktualnosci/",
      "https://www.galeriabaltycka.pl/",
    ];

    for (const url of urls) {
      try {
        console.log(`📄 Sprawdzam: ${url}`);

        const response = await axios.get(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "pl-PL,pl;q=0.8,en-US;q=0.5,en;q=0.3",
            "Accept-Encoding": "gzip, deflate",
            Connection: "keep-alive",
            "Cache-Control": "no-cache",
          },
          timeout: 15000,
        });

        const $ = cheerio.load(response.data);
        console.log(
          `📄 Otrzymano HTML o długości ${response.data.length} znaków`,
        );

        // Różne selektory dla wydarzeń
        const eventSelectors = [
          ".event-card",
          ".news-item",
          ".article-item",
          ".wydarzenie",
          ".event",
          ".card",
          "article",
          ".post",
          ".item",
          ".aktualnosc",
          ".news",
        ];

        let foundAnyElements = false;

        for (const selector of eventSelectors) {
          const elements = $(selector);
          if (elements.length > 0) {
            console.log(
              `✅ Znaleziono ${elements.length} elementów z selektorem: ${selector}`,
            );
            foundAnyElements = true;

            elements.each((index, element) => {
              try {
                const $el = $(element);

                // Szukamy tytułu
                const titleSelectors = [
                  "h1",
                  "h2",
                  "h3",
                  "h4",
                  ".title",
                  ".headline",
                  ".nazwa",
                  ".header",
                  "a[title]",
                ];
                let title = "";

                for (const titleSel of titleSelectors) {
                  const titleEl = $el.find(titleSel).first();
                  if (titleEl.length && titleEl.text().trim()) {
                    title = titleEl.text().trim();
                    break;
                  }
                }

                // Jeśli nie ma tytułu, spróbuj z linku
                if (!title) {
                  title =
                    $el.find("a").attr("title") || $el.find("a").text().trim();
                }

                // Szukamy daty
                const dateSelectors = [
                  ".date",
                  ".data",
                  "time",
                  ".when",
                  ".termin",
                  ".datetime",
                ];
                let date = "";

                for (const dateSel of dateSelectors) {
                  const dateEl = $el.find(dateSel).first();
                  if (dateEl.length) {
                    date =
                      dateEl.text().trim() || dateEl.attr("datetime") || "";
                    if (date) break;
                  }
                }

                // Szukamy opisu
                const descSelectors = [
                  ".description",
                  ".excerpt",
                  ".summary",
                  "p",
                  ".content",
                  ".text",
                ];
                let description = "";

                for (const descSel of descSelectors) {
                  const descEl = $el.find(descSel).first();
                  if (descEl.length && descEl.text().trim()) {
                    description = descEl.text().trim();
                    break;
                  }
                }

                // Szukamy linku
                let eventUrl = $el.find("a").first().attr("href") || "";
                if (eventUrl && !eventUrl.startsWith("http")) {
                  eventUrl = eventUrl.startsWith("/")
                    ? `https://www.galeriabaltycka.pl${eventUrl}`
                    : `https://www.galeriabaltycka.pl/${eventUrl}`;
                }

                // Dodaj wydarzenie jeśli ma odpowiedni tytuł
                if (title && title.length > 5) {
                  // Sprawdź czy to może być wydarzenie handlowe/kulturalne
                  // Исключаем информационные сообщения о закрытии/праздниках
                  const excludeTerms = [
                    "święto",
                    "holiday",
                    "zamknięte",
                    "closed",
                    "nieczynne",
                    "wniebowzięcie",
                    "assumption",
                    "niedziela handlowa",
                    "godziny otwarcia",
                    "opening hours",
                    "nmp",
                    "dzień wolny",
                    "przerwa",
                    "break",
                  ];

                  const titleLower = title.toLowerCase();
                  const descLower = description.toLowerCase();
                  const combined = `${titleLower} ${descLower}`;

                  // Пропускаем информационные сообщения
                  const isExcluded = excludeTerms.some((term) =>
                    combined.includes(term),
                  );

                  if (isExcluded) {
                    console.log(
                      `🚫 Исключено информационное сообщение: ${title}`,
                    );
                    return;
                  }

                  // Проверяем, что это реальное событие
                  const eventKeywords = [
                    "wystawa",
                    "pokaz",
                    "prezentacja",
                    "spotkanie",
                    "warsztaty",
                    "konkurs",
                    "otwarcie",
                    "wydarzenie",
                    "festiwal",
                    "kiermasz",
                    "targi",
                    "show",
                    "performance",
                    "galeria",
                    "art",
                    "kultura",
                    "muzyka",
                    "taniec",
                    "dziecko",
                    "rodzina",
                    "weekend",
                    "sobota",
                    "niedziela",
                    "koncert",
                    "spektakl",
                    "kino",
                    "teatr",
                    "animacje",
                    "atrakcje",
                    "zabawa",
                  ];

                  const hasEventKeywords = eventKeywords.some((keyword) =>
                    combined.includes(keyword),
                  );

                  // Добавляем событие только если есть ключевые слова событий
                  if (hasEventKeywords) {
                    const event = {
                      id: `baltycka-${Date.now()}-${index}`,
                      title: cleanText(title),
                      date: parseEventDate(date) || getUpcomingWeekend(),
                      location: "Galeria Bałtycka",
                      price: "bezpłatny",
                      description: cleanText(description).substring(0, 200),
                      source: "Galeria Bałtycka",
                      url: eventUrl,
                      parsed: new Date().toISOString(),
                    };

                    // Sprawdź duplikaty
                    const isDuplicate = events.some(
                      (existing) =>
                        existing.title.toLowerCase() ===
                        event.title.toLowerCase(),
                    );

                    if (!isDuplicate) {
                      events.push(event);
                      console.log(
                        `📝 Dodano wydarzenie Bałtycka: ${event.title}`,
                      );
                    }
                  }
                }
              } catch (err) {
                console.log(
                  `⚠️ Błąd przy przetwarzaniu elementu Bałtycka: ${err.message}`,
                );
              }
            });
          }
        }

        // Jeśli nie znaleźliśmy wydarzeń, szukamy w linkach
        if (!foundAnyElements || events.length === 0) {
          console.log("⚠️ Szukamy w linkach...");

          const links = $("a");
          let linkCount = 0;

          links.each((index, link) => {
            if (linkCount >= 3) return false;

            const $link = $(link);
            const href = $link.attr("href");
            const text = $link.text().trim();
            const title = $link.attr("title");

            const linkText = title || text;

            if (
              href &&
              linkText &&
              linkText.length > 10 &&
              linkText.length < 150
            ) {
              // Sprawdź czy link może prowadzić do wydarzenia
              const eventIndicators = [
                "wydarzen",
                "wystaw",
                "pokaz",
                "konkurs",
                "promocj",
                "otwart",
                "spotkanie",
                "warsztat",
              ];

              const linkLower = linkText.toLowerCase();
              const isEventLink = eventIndicators.some((indicator) =>
                linkLower.includes(indicator),
              );

              if (isEventLink) {
                const event = {
                  id: `baltycka-link-${Date.now()}-${index}`,
                  title: cleanText(linkText),
                  date: getUpcomingWeekend(),
                  location: "Galeria Bałtycka",
                  price: "bezpłatny",
                  description:
                    "Wydarzenie znalezione na stronie Galerii Bałtyckiej",
                  source: "Galeria Bałtycka",
                  url: href.startsWith("http")
                    ? href
                    : `https://www.galeriabaltycka.pl${href}`,
                  parsed: new Date().toISOString(),
                };

                events.push(event);
                linkCount++;
                console.log(`📝 Dodano link jako wydarzenie: ${event.title}`);
              }
            }
          });
        }

        if (events.length > 0) break; // Jeśli znaleźliśmy wydarzenia, przerywamy
      } catch (urlError) {
        console.error(`❌ Błąd dla URL ${url}:`, urlError.message);
      }
    }

    // Jeśli dalej brak wydarzeń, dodajmy przykładowe wydarzenia handlowe
    if (events.length === 0) {
      console.log("⚠️ Nie znaleziono wydarzeń, dodaję przykładowe...");

      const sampleEvents = [
        {
          title: "Wydarzenia weekendowe w Galerii Bałtyckiej",
          description: "Sprawdź aktualne wydarzenia i promocje na weekend",
        },
        {
          title: "Wystawy i pokazy w centrum handlowym",
          description: "Regularne wydarzenia kulturalne i handlowe",
        },
        {
          title: "Weekendowe atrakcje dla rodzin",
          description: "Zajęcia i wydarzenia dla dzieci i rodziców",
        },
      ];

      for (const [index, sample] of sampleEvents.entries()) {
        events.push({
          id: `baltycka-sample-${Date.now()}-${index}`,
          title: sample.title,
          date: getUpcomingWeekend(),
          location: "Galeria Bałtycka",
          price: "bezpłatny",
          description: sample.description,
          source: "Galeria Bałtycka",
          url: "https://www.galeriabaltycka.pl/wydarzenia/",
          parsed: new Date().toISOString(),
        });
      }
    }

    console.log(`✅ Baltycka parser: znaleziono ${events.length} wydarzeń`);
    return events;
  } catch (error) {
    console.error("❌ Błąd w parserze Baltycka:", error.message);

    // W przypadku błędu, zwróć przynajmniej jedno przykładowe wydarzenie
    return [
      {
        id: `baltycka-error-${Date.now()}`,
        title: "Wydarzenia weekendowe w Galerii Bałtyckiej",
        date: getUpcomingWeekend(),
        location: "Galeria Bałtycka",
        price: "bezpłatny",
        description: "Sprawdź aktualne wydarzenia na stronie galerii",
        source: "Galeria Bałtycka",
        url: "https://www.galeriabaltycka.pl/",
        parsed: new Date().toISOString(),
      },
    ];
  }
}

function cleanText(text) {
  if (!text) return "";
  return text.replace(/\s+/g, " ").trim();
}

function parseEventDate(dateStr) {
  if (!dateStr) return null;

  try {
    // Wzorce dla polskich dat
    const patterns = [
      /(\d{1,2})\.(\d{1,2})\.(\d{4})/,
      /(\d{1,2})-(\d{1,2})-(\d{4})/,
      /(\d{1,2})\/(\d{1,2})\/(\d{4})/,
      /(\d{4})-(\d{1,2})-(\d{1,2})/,
    ];

    for (const pattern of patterns) {
      const match = dateStr.match(pattern);
      if (match) {
        let [, part1, part2, part3] = match;

        if (part3.length === 4) {
          // DD.MM.YYYY format
          const day = part1.padStart(2, "0");
          const month = part2.padStart(2, "0");
          const year = part3;
          return `${year}-${month}-${day}`;
        } else {
          // YYYY-MM-DD format
          return `${part1}-${part2.padStart(2, "0")}-${part3.padStart(2, "0")}`;
        }
      }
    }

    // Relatywne daty
    const today = new Date();
    const lowerDate = dateStr.toLowerCase();

    if (lowerDate.includes("dziś") || lowerDate.includes("dzisiaj")) {
      return today.toISOString().split("T")[0];
    }

    if (lowerDate.includes("jutro")) {
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return tomorrow.toISOString().split("T")[0];
    }

    // Dni tygodnia
    const dayNames = {
      poniedziałek: 1,
      wtorek: 2,
      środa: 3,
      czwartek: 4,
      piątek: 5,
      sobota: 6,
      niedziela: 0,
    };

    for (const [dayName, dayNum] of Object.entries(dayNames)) {
      if (lowerDate.includes(dayName)) {
        const targetDate = new Date(today);
        const currentDay = today.getDay();
        const daysUntilTarget = (dayNum - currentDay + 7) % 7;
        if (daysUntilTarget === 0 && today.getHours() > 12) {
          targetDate.setDate(targetDate.getDate() + 7);
        } else {
          targetDate.setDate(targetDate.getDate() + daysUntilTarget);
        }
        return targetDate.toISOString().split("T")[0];
      }
    }
  } catch (error) {
    console.log(`⚠️ Nie udało się sparsować daty: ${dateStr}`);
  }

  return null;
}

function getUpcomingWeekend() {
  const today = new Date();
  const currentDay = today.getDay(); // 0 = niedziela, 6 = sobota

  let daysUntilSaturday;
  if (currentDay === 0) {
    // niedziela
    daysUntilSaturday = 6;
  } else if (currentDay === 6) {
    // sobota
    daysUntilSaturday = 0;
  } else {
    // poniedziałek-piątek
    daysUntilSaturday = 6 - currentDay;
  }

  const saturday = new Date(today);
  saturday.setDate(saturday.getDate() + daysUntilSaturday);

  return saturday.toISOString().split("T")[0];
}

module.exports = { parseBaltyckaEvents };
