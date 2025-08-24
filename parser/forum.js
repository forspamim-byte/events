// parser/forum.js
const puppeteer = require("puppeteer");
const axios = require("axios");
const cheerio = require("cheerio");

async function parseForumEvents() {
  console.log("🏛️ Parsing Forum Gdańsk weekend events...");

  const events = [];

  try {
    // Try HTTP request first
    await parseWithAxios(events);

    // If we need more events, try Puppeteer
    if (events.length < 3) {
      await parseWithPuppeteer(events);
    }

    console.log(`✅ Forum parser: found ${events.length} weekend events`);
    return events;
  } catch (error) {
    console.error("❌ Error in Forum parser:", error.message);
    return events;
  }
}

async function parseWithAxios(events) {
  try {
    const urls = [
      "https://www.forumgdansk.pl/wydarzenia",
      "https://www.forumgdansk.pl/aktualnosci",
      "https://www.forumgdansk.pl/",
    ];

    for (const url of urls) {
      try {
        console.log(`📄 Checking: ${url}`);

        const response = await axios.get(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "pl-PL,pl;q=0.8,en-US;q=0.5,en;q=0.3",
            "Accept-Encoding": "gzip, deflate",
            Connection: "keep-alive",
          },
          timeout: 15000,
        });

        const $ = cheerio.load(response.data);
        console.log(`📄 Received HTML: ${response.data.length} characters`);

        // Look for specific event elements
        const eventSelectors = [
          ".event-card",
          ".event-item",
          ".news-item",
          "article",
          ".post",
          ".wydarzenie",
          ".aktualnosc",
          ".card",
          ".item",
        ];

        let foundAnyElements = false;

        for (const selector of eventSelectors) {
          const elements = $(selector);
          if (elements.length > 0) {
            console.log(
              `✅ Found ${elements.length} elements with selector: ${selector}`,
            );
            foundAnyElements = true;

            elements.each((index, element) => {
              try {
                const $el = $(element);

                // Extract title
                const titleSelectors = [
                  "h1",
                  "h2",
                  "h3",
                  "h4",
                  ".title",
                  ".headline",
                  ".name",
                  "a[title]",
                  "strong",
                ];
                let title = "";

                for (const titleSel of titleSelectors) {
                  const titleEl = $el.find(titleSel).first();
                  if (titleEl.length && titleEl.text().trim()) {
                    title = titleEl.text().trim();
                    break;
                  }
                }

                if (!title) {
                  title =
                    $el.find("a").attr("title") || $el.find("a").text().trim();
                }

                // Extract date
                const dateSelectors = [
                  ".date",
                  ".data",
                  "time",
                  ".when",
                  ".termin",
                ];
                let dateText = "";

                for (const dateSel of dateSelectors) {
                  const dateEl = $el.find(dateSel).first();
                  if (dateEl.length) {
                    dateText =
                      dateEl.text().trim() || dateEl.attr("datetime") || "";
                    if (dateText) break;
                  }
                }

                // Extract description
                const descSelectors = [
                  ".description",
                  ".excerpt",
                  "p",
                  ".content",
                  ".summary",
                ];
                let description = "";

                for (const descSel of descSelectors) {
                  const descEl = $el.find(descSel).first();
                  if (descEl.length && descEl.text().trim()) {
                    description = descEl.text().trim();
                    if (description.length > 20) break;
                  }
                }

                // Get full text if no description
                if (!description || description.length < 20) {
                  const fullText = $el.text().trim();
                  if (fullText.length > 50) {
                    description = fullText.substring(0, 200) + "...";
                  }
                }

                // Extract URL
                let eventUrl = $el.find("a").first().attr("href") || "";
                if (eventUrl && !eventUrl.startsWith("http")) {
                  eventUrl = eventUrl.startsWith("/")
                    ? `https://www.forumgdansk.pl${eventUrl}`
                    : `https://www.forumgdansk.pl/${eventUrl}`;
                }

                // Validate event
                if (
                  title &&
                  title.length > 3 &&
                  isValidForumEvent(title, description)
                ) {
                  const parsedDate = parseDate(dateText);

                  // Only include weekend events in next 2 weeks
                  if (parsedDate && isWeekendInNext2Weeks(parsedDate)) {
                    const event = {
                      id: `forum-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 9)}`,
                      title: cleanText(title),
                      date: parsedDate,
                      location: "Forum Gdańsk",
                      price: "Free",
                      description: cleanText(description),
                      source: "Forum Gdańsk",
                      url: eventUrl,
                      parsed: new Date().toISOString(),
                    };

                    // Check for duplicates
                    const isDuplicate = events.some(
                      (existing) =>
                        existing.title.toLowerCase() ===
                          event.title.toLowerCase() &&
                        existing.date === event.date,
                    );

                    if (!isDuplicate) {
                      events.push(event);
                      console.log(
                        `📝 Added Forum event: ${event.title} on ${event.date}`,
                      );
                    }
                  }
                }
              } catch (err) {
                console.log(
                  `⚠️ Error processing Forum element: ${err.message}`,
                );
              }
            });
          }
        }

        // If no structured events found, look at links for events
        if (!foundAnyElements || events.length === 0) {
          console.log("🔗 Searching links for events...");

          $("a").each((index, link) => {
            const $link = $(link);
            const href = $link.attr("href");
            const text = $link.text().trim();

            if (
              href &&
              text &&
              text.length > 10 &&
              text.length < 150 &&
              isValidForumEvent(text, "") &&
              events.length < 5
            ) {
              const eventDate =
                extractDateFromLink(text) || getUpcomingWeekend();

              if (isWeekendInNext2Weeks(eventDate)) {
                const event = {
                  id: `forum-link-${Date.now()}-${index}`,
                  title: cleanText(text),
                  date: eventDate,
                  location: "Forum Gdańsk",
                  price: "Free",
                  description: "Event found via link analysis",
                  source: "Forum Gdańsk",
                  url: href.startsWith("http")
                    ? href
                    : `https://www.forumgdansk.pl${href}`,
                  parsed: new Date().toISOString(),
                };

                events.push(event);
                console.log(`📝 Added from link: ${event.title}`);
              }
            }
          });
        }

        if (events.length > 0) break; // Stop if we found events
      } catch (urlError) {
        console.error(`❌ Błąd dla URL ${url}:`, urlError.message);
      }
    }
  } catch (error) {
    console.error("❌ Błąd w parseWithAxios:", error.message);
  }
}

async function parseWithPuppeteer(events) {
  let browser;
  try {
    console.log("🤖 Uruchamiamy Puppeteer dla Forum...");

    browser = await puppeteer.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-web-security",
        "--disable-features=VizDisplayCompositor",
      ],
    });

    const page = await browser.newPage();

    await page.setUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36",
    );

    // Blokuj zbędne zasoby dla szybszego ładowania
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (
        req.resourceType() === "stylesheet" ||
        req.resourceType() === "font" ||
        req.resourceType() === "image"
      ) {
        req.abort();
      } else {
        req.continue();
      }
    });

    const urls = [
      "https://www.forumgdansk.pl",
      "https://www.forumgdansk.pl/aktualnosci",
    ];

    for (const url of urls) {
      try {
        console.log(`🤖 Puppeteer sprawdza: ${url}`);

        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 15000,
        });

        // Czekamy na załadowanie zawartości
        await page.waitForTimeout(2000);

        const pageEvents = await page.evaluate(() => {
          const eventElements = document.querySelectorAll(
            ".news-item, .event-card, .event-item, article, .post, .card, .item, .aktualnosc",
          );

          return Array.from(eventElements)
            .slice(0, 10)
            .map((element, index) => {
              try {
                const titleEl =
                  element.querySelector("h1, h2, h3, h4, .title, .headline") ||
                  element.querySelector("a[title]") ||
                  element.querySelector("a");
                const title = titleEl
                  ? titleEl.getAttribute("title") || titleEl.textContent?.trim()
                  : "";

                const dateEl = element.querySelector(
                  ".date, .data, time, .when",
                );
                const date = dateEl
                  ? dateEl.getAttribute("datetime") ||
                    dateEl.textContent?.trim()
                  : "";

                const descEl = element.querySelector(
                  ".description, .excerpt, p, .content",
                );
                const description = descEl ? descEl.textContent?.trim() : "";

                const linkEl = element.querySelector("a");
                const url = linkEl ? linkEl.href : "";

                if (title && title.length > 5) {
                  return {
                    title: title.substring(0, 200),
                    date: date,
                    description: description
                      ? description.substring(0, 200)
                      : "",
                    url: url,
                  };
                }
                return null;
              } catch (err) {
                console.log("Błąd przy przetwarzaniu elementu:", err);
                return null;
              }
            })
            .filter(Boolean);
        });

        for (const [index, pageEvent] of pageEvents.entries()) {
          if (pageEvent && pageEvent.title) {
            const event = {
              id: `forum-puppeteer-${Date.now()}-${index}`,
              title: cleanText(pageEvent.title),
              date: parseDate(pageEvent.date) || getUpcomingWeekend(),
              location: "Forum Gdańsk",
              price: "bezpłatny",
              description: cleanText(pageEvent.description),
              source: "Forum Gdańsk",
              url: pageEvent.url,
              parsed: new Date().toISOString(),
            };

            // Sprawdź duplikaty
            const isDuplicate = events.some(
              (existing) =>
                existing.title.toLowerCase() === event.title.toLowerCase(),
            );

            if (!isDuplicate) {
              events.push(event);
              console.log(`📝 Puppeteer dodał wydarzenie: ${event.title}`);
            }
          }
        }

        if (events.length > 5) break; // Wystarczająca liczba wydarzeń
      } catch (pageError) {
        console.error(`❌ Puppeteer błąd dla ${url}:`, pageError.message);
      }
    }
  } catch (error) {
    console.error("❌ Błąd Puppeteer Forum:", error.message);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

function isValidForumEvent(title, description) {
  if (!title || title.length < 3) return false;

  const combined = `${title} ${description}`.toLowerCase();

  // Exclude unwanted content
  const excludeTerms = [
    "święto",
    "holiday",
    "zamknięte",
    "closed",
    "nieczynne",
    "godziny otwarcia",
    "opening hours",
    "niedziela handlowa",
    "kontakt",
    "contact",
    "więcej informacji",
    "karta podarunkowa",
    "gift card",
    "eurospar",
    "promocja",
    "okazja",
    "rabat",
    "sklep",
    "zakupy",
    "poniedziałek",
    "wtorek",
    "środa",
    "czwartek",
    "piątek",
    "mapa",
    "parking",
    "regulamin",
  ];

  if (excludeTerms.some((term) => combined.includes(term))) return false;

  // Require event keywords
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
    "galeria",
    "gallery",
    "muzeum",
    "museum",
    "teatr",
    "theater",
    "kino",
    "cinema",
    "film",
    "movie",
    "taniec",
    "dance",
    "muzyka",
    "music",
    "sztuka",
    "art",
    "kultura",
    "culture",
    "rodzinne",
    "family",
    "dzieci",
    "kids",
    "animacje",
    "animations",
  ];

  return eventKeywords.some((keyword) => combined.includes(keyword));
}

function cleanText(text) {
  if (!text) return "";
  return text
    .replace(/\s+/g, " ")
    .replace(/\n+/g, " ")
    .trim()
    .substring(0, 300);
}

function parseDate(dateStr) {
  if (!dateStr) return null;

  try {
    const patterns = [
      /(\d{1,2})\.(\d{1,2})\.(\d{4})/,
      /(\d{1,2})-(\d{1,2})-(\d{4})/,
      /(\d{4})-(\d{1,2})-(\d{1,2})/,
    ];

    for (const pattern of patterns) {
      const match = dateStr.match(pattern);
      if (match) {
        const [, part1, part2, part3] = match;
        if (part3.length === 4) {
          return `${part3}-${part2.padStart(2, "0")}-${part1.padStart(2, "0")}`;
        } else {
          return `${part1}-${part2.padStart(2, "0")}-${part3.padStart(2, "0")}`;
        }
      }
    }

    // Handle relative dates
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

    // Handle day names
    const dayNames = {
      sobota: 6,
      niedziela: 0,
      saturday: 6,
      sunday: 0,
    };

    for (const [dayName, dayNum] of Object.entries(dayNames)) {
      if (lowerDate.includes(dayName)) {
        return getNextWeekday(dayNum).toISOString().split("T")[0];
      }
    }
  } catch (error) {
    console.log(`⚠️ Failed to parse date: ${dateStr}`);
  }

  return null;
}

function extractDateFromLink(text) {
  const dateMatch = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dateMatch) {
    const [, day, month, year] = dateMatch;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return null;
}

function getNextWeekday(targetDay) {
  const today = new Date();
  const currentDay = today.getDay();
  const daysUntilTarget = (targetDay - currentDay + 7) % 7;

  if (daysUntilTarget === 0 && today.getHours() > 18) {
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);
    return nextWeek;
  }

  const targetDate = new Date(today);
  targetDate.setDate(targetDate.getDate() + daysUntilTarget);
  return targetDate;
}

function getUpcomingWeekend() {
  const today = new Date();
  const currentDay = today.getDay();

  let daysUntilSaturday;
  if (currentDay === 0) {
    daysUntilSaturday = 6;
  } else if (currentDay === 6) {
    daysUntilSaturday = 0;
  } else {
    daysUntilSaturday = 6 - currentDay;
  }

  const saturday = new Date(today);
  saturday.setDate(saturday.getDate() + daysUntilSaturday);
  return saturday.toISOString().split("T")[0];
}

function isWeekendInNext2Weeks(dateStr) {
  try {
    const eventDate = new Date(dateStr);
    const today = new Date();
    const twoWeeksFromNow = new Date();
    twoWeeksFromNow.setDate(today.getDate() + 14);

    if (eventDate < today || eventDate > twoWeeksFromNow) {
      return false;
    }

    const dayOfWeek = eventDate.getDay();
    return dayOfWeek === 0 || dayOfWeek === 6; // Saturday or Sunday
  } catch (error) {
    return false;
  }
}

module.exports = { parseForumEvents };
