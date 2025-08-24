// parser/trojmiasto.js
const axios = require("axios");
const cheerio = require("cheerio");

async function parseTrojmiastoEvents() {
  console.log("📅 Parsing Trojmiasto.pl weekend events...");

  const events = [];

  try {
    // URLs for weekend events with better targeting
    const urls = [
      "https://imprezy.trojmiasto.pl/kalendarz-imprez/dni,weekend.html",
      "https://imprezy.trojmiasto.pl/kalendarz-imprez/dni,sobota.html",
      "https://imprezy.trojmiasto.pl/kalendarz-imprez/dni,niedziela.html",
      "https://imprezy.trojmiasto.pl/kalendarz-imprez/dni,7dni.html",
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
            "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.8",
            "Cache-Control": "no-cache",
            Pragma: "no-cache",
          },
          timeout: 20000,
        });

        const $ = cheerio.load(response.data);
        console.log(`📄 Received HTML: ${response.data.length} characters`);

        // Look for event containers with multiple selectors
        const eventSelectors = [
          'div[class*="event"]',
          'div[class*="impreza"]',
          'div[class*="item"]',
          "article",
          ".list-item",
          ".event-item",
          ".impreza-item",
          "div[data-event]",
          ".calendar-event",
          ".event-card",
        ];

        let foundEvents = false;

        for (const selector of eventSelectors) {
          const elements = $(selector);

          if (elements.length > 0) {
            console.log(
              `✅ Found ${elements.length} elements with selector: ${selector}`,
            );
            foundEvents = true;

            elements.each((index, element) => {
              try {
                const $el = $(element);

                // Extract title from various possible locations
                const titleSelectors = [
                  "h1",
                  "h2",
                  "h3",
                  "h4",
                  ".title",
                  ".name",
                  ".event-title",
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

                // Get title from link if not found
                if (!title) {
                  const linkTitle =
                    $el.find("a").attr("title") || $el.find("a").text().trim();
                  if (linkTitle && linkTitle.length > 5) title = linkTitle;
                }

                // Extract date information
                const dateSelectors = [
                  ".date",
                  ".data",
                  "time",
                  ".datetime",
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

                // Extract location
                const locationSelectors = [
                  ".location",
                  ".miejsce",
                  ".where",
                  ".venue",
                  ".place",
                ];
                let location = "Trójmiasto";

                for (const locSel of locationSelectors) {
                  const locEl = $el.find(locSel).first();
                  if (locEl.length && locEl.text().trim()) {
                    location = locEl.text().trim();
                    break;
                  }
                }

                // Extract description - get more detailed text
                let description = "";
                const descSelectors = [
                  ".description",
                  ".excerpt",
                  ".summary",
                  "p",
                  ".content",
                ];

                for (const descSel of descSelectors) {
                  const descEl = $el.find(descSel).first();
                  if (descEl.length && descEl.text().trim()) {
                    description = descEl.text().trim();
                    if (description.length > 20) break;
                  }
                }

                // Get full event text if no specific description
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
                    ? `https://imprezy.trojmiasto.pl${eventUrl}`
                    : `https://imprezy.trojmiasto.pl/${eventUrl}`;
                }

                // Check if this looks like a real event
                if (
                  title &&
                  title.length > 3 &&
                  isValidEvent(title, description)
                ) {
                  const parsedDate = parsePolishDate(dateText);

                  // Only include weekend events in the next 2 weeks
                  if (parsedDate && isWeekendInNext2Weeks(parsedDate)) {
                    const event = {
                      id: `trojmiasto-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 9)}`,
                      title: cleanText(title),
                      date: parsedDate,
                      location: cleanText(location),
                      price: "Free", // Assuming free events for now
                      description: cleanText(description),
                      source: "Trojmiasto.pl",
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
                        `📝 Added event: ${event.title} on ${event.date}`,
                      );
                    }
                  }
                }
              } catch (err) {
                console.log(`⚠️ Error processing element: ${err.message}`);
              }
            });
          }
        }

        // If no structured events found, try to parse from links
        if (!foundEvents || events.length === 0) {
          await tryParseFromLinks($, events);
        }

        if (events.length > 0) break; // Stop if we found events
      } catch (urlError) {
        console.error(`❌ Error for URL ${url}: ${urlError.message}`);
      }
    }

    // Try specific event categories if still no events
    if (events.length === 0) {
      await tryParseEventCategories(events);
    }

    console.log(`✅ Trojmiasto parser: found ${events.length} weekend events`);
    return events;
  } catch (error) {
    console.error("❌ Error in Trojmiasto parser:", error.message);
    return events;
  }
}

// Helper function to parse from links
async function tryParseFromLinks($, events) {
  console.log("🔗 Trying to parse events from links...");

  const eventLinks = [];

  $("a").each((index, link) => {
    const $link = $(link);
    const href = $link.attr("href");
    const text = $link.text().trim();

    if (href && text && text.length > 10 && text.length < 200) {
      // Look for links that seem like events
      if (
        href.includes("impreza") ||
        href.includes("wydarzenie") ||
        href.includes("event") ||
        href.includes("koncert") ||
        href.includes("wystawa") ||
        href.includes("spektakl")
      ) {
        const eventDate = extractDateFromText(text);
        if (eventDate && isWeekendInNext2Weeks(eventDate)) {
          eventLinks.push({
            title: text,
            url: href.startsWith("http")
              ? href
              : `https://imprezy.trojmiasto.pl${href}`,
            date: eventDate,
          });
        }
      }
    }
  });

  // Process the most promising links
  for (const link of eventLinks.slice(0, 5)) {
    if (isValidEvent(link.title, "")) {
      events.push({
        id: `trojmiasto-link-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        title: cleanText(link.title),
        date: link.date,
        location: "Trójmiasto",
        price: "Free",
        description: "Event found via link analysis",
        source: "Trojmiasto.pl",
        url: link.url,
        parsed: new Date().toISOString(),
      });

      console.log(`📝 Added from link: ${link.title} on ${link.date}`);
    }
  }
}

// Helper function to try specific event categories
async function tryParseEventCategories(events) {
  console.log("🎯 Trying specific event categories...");

  const categories = [
    "koncerty",
    "teatr-opera",
    "wystawy",
    "film-kino",
    "dla-dzieci",
    "sport-rekreacja",
  ];

  for (const category of categories.slice(0, 2)) {
    // Limit to avoid too many requests
    try {
      const url = `https://imprezy.trojmiasto.pl/kalendarz-imprez/${category}/dni,weekend.html`;
      console.log(`🎨 Checking category: ${url}`);

      const response = await axios.get(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        timeout: 15000,
      });

      const $ = cheerio.load(response.data);

      // Look for event listings in category pages
      $("a").each((index, link) => {
        const $link = $(link);
        const href = $link.attr("href");
        const text = $link.text().trim();

        if (href && text && text.length > 10 && isValidEvent(text, "")) {
          const eventDate = getUpcomingWeekend();

          events.push({
            id: `trojmiasto-category-${Date.now()}-${index}`,
            title: cleanText(text),
            date: eventDate,
            location: "Trójmiasto",
            price: "Free",
            description: `${category} event in Tricity area`,
            source: "Trojmiasto.pl",
            url: href.startsWith("http")
              ? href
              : `https://imprezy.trojmiasto.pl${href}`,
            parsed: new Date().toISOString(),
          });
        }
      });

      if (events.length >= 3) break; // Limit number of events per category
    } catch (error) {
      console.log(`⚠️ Error parsing category ${category}: ${error.message}`);
    }
  }
}

function isValidEvent(title, description) {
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
    "wyprzedaż",
    "sklep",
    "zakupy",
    "cena",
    "poniedziałek",
    "wtorek",
    "środa",
    "czwartek",
    "piątek",
    "mapa",
    "parking",
    "dojazd",
    "regulamin",
  ];

  const isExcluded = excludeTerms.some((term) => combined.includes(term));
  if (isExcluded) return false;

  // Require event keywords for validation
  const eventKeywords = [
    "koncert",
    "concert",
    "wystawa",
    "exhibition",
    "spektakl",
    "show",
    "warsztaty",
    "workshop",
    "festiwal",
    "festival",
    "pokaz",
    "performance",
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
    "galeria",
    "gallery",
    "muzeum",
    "museum",
  ];

  return eventKeywords.some((keyword) => combined.includes(keyword));
}

function parsePolishDate(dateStr) {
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
        const targetDate = getNextWeekday(dayNum);
        return targetDate.toISOString().split("T")[0];
      }
    }
  } catch (error) {
    console.log(`⚠️ Failed to parse date: ${dateStr}`);
  }

  return null;
}

function extractDateFromText(text) {
  // Try to extract date from text that might contain date info
  const dateMatch = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dateMatch) {
    const [, day, month, year] = dateMatch;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  // If no explicit date, assume upcoming weekend
  return getUpcomingWeekend();
}

function getNextWeekday(targetDay) {
  const today = new Date();
  const currentDay = today.getDay();
  const daysUntilTarget = (targetDay - currentDay + 7) % 7;

  if (daysUntilTarget === 0 && today.getHours() > 18) {
    // If it's the same day but evening, get next week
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
  const currentDay = today.getDay(); // 0 = Sunday, 6 = Saturday

  let daysUntilSaturday;
  if (currentDay === 0) {
    // Sunday
    daysUntilSaturday = 6;
  } else if (currentDay === 6) {
    // Saturday
    daysUntilSaturday = 0;
  } else {
    // Monday-Friday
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

    // Check if date is within next 2 weeks
    if (eventDate < today || eventDate > twoWeeksFromNow) {
      return false;
    }

    // Check if it's weekend (Saturday = 6, Sunday = 0)
    const dayOfWeek = eventDate.getDay();
    return dayOfWeek === 0 || dayOfWeek === 6;
  } catch (error) {
    return false;
  }
}

function cleanText(text) {
  if (!text) return "";
  return text
    .replace(/\s+/g, " ")
    .replace(/\n+/g, " ")
    .trim()
    .substring(0, 300);
}

module.exports = { parseTrojmiastoEvents };
