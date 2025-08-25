// parser/trojmiasto.js
const axios = require("axios");
const cheerio = require("cheerio");

async function parseTrojmiastoEvents() {
  console.log("📅 Parsing Trojmiasto.pl weekend events...");

  const events = [];

  try {
    // URLs for free events with targeting all three cities
    const urls = [
      "https://www.trojmiasto.pl/imprezy/kalendarz-imprez/dni,30dni,wstepwolny,1,o0,1.html",
      "https://www.trojmiasto.pl/imprezy/kalendarz-imprez/dni,30dni,wstepwolny,1,o0,1,miasto,gda%C5%84sk.html",
      "https://www.trojmiasto.pl/imprezy/kalendarz-imprez/dni,30dni,wstepwolny,1,o0,1,miasto,gdynia.html",
      "https://www.trojmiasto.pl/imprezy/kalendarz-imprez/dni,30dni,wstepwolny,1,o0,1,miasto,sopot.html",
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

        // Look for event containers with actual website selectors
        const eventSelectors = [
          ".event__item",
          "div[itemscope][data-imp-types-ids]",
          ".event__item__wrapper",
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

                // Extract title from actual website structure
                let title = "";

                // Try to find title in the event item structure
                const titleElement = $el.find(".event__item__title").first();
                if (titleElement.length) {
                  title = titleElement.text().trim();
                }

                // If no title found, try alternative selectors
                if (!title) {
                  const titleLink = $el
                    .find(".event__item__title__name a")
                    .first();
                  if (titleLink.length) {
                    title = titleLink.text().trim();
                  }
                }

                // Extract date information
                let dateText = "";
                let startDate = "";

                // Try to get date from startDate attribute
                const startDateElement = $el
                  .find("[itemprop='startDate']")
                  .first();
                if (startDateElement.length) {
                  startDate =
                    startDateElement.attr("content") ||
                    startDateElement.text().trim();
                  dateText = startDateElement.text().trim();
                }

                // If no date found, try other selectors
                if (!dateText && !startDate) {
                  const dateElement = $el.find(".event__item__date").first();
                  if (dateElement.length) {
                    dateText = dateElement.text().trim();
                  }
                }

                // Extract location
                let location = "Trójmiasto";
                let city = "";

                const locationElement = $el
                  .find(".event__item__location")
                  .first();
                if (locationElement.length) {
                  const cityElement = locationElement
                    .find(".event__item__location__city")
                    .first();
                  const placeElement = locationElement
                    .find(".event__item__location__place")
                    .first();

                  if (cityElement.length) {
                    city = cityElement.text().trim().replace(/,$/, "");
                  }
                  if (placeElement.length) {
                    const place = placeElement.text().trim();
                    location = city ? `${city}, ${place}` : place;
                  } else if (city) {
                    location = city;
                  }
                }

                // Extract description from event types
                let description = "";
                const typesElements = $el.find(".event__item__types__link");
                if (typesElements.length > 0) {
                  const types = typesElements
                    .map((i, el) => $(el).text().trim())
                    .get()
                    .filter((type) => type.length > 0)
                    .join(", ");
                  if (types) {
                    description = types;
                  }
                }

                // Fallback to title
                if (!description) {
                  description = title;
                }

                // Extract URL
                let eventUrl = "";
                const linkElement =
                  $el.find(".event__item__title").first() ||
                  $el.find("a").first();
                if (linkElement.length) {
                  eventUrl = linkElement.attr("href") || "";
                  if (eventUrl && !eventUrl.startsWith("http")) {
                    eventUrl = eventUrl.startsWith("/")
                      ? `https://www.trojmiasto.pl${eventUrl}`
                      : `https://www.trojmiasto.pl/${eventUrl}`;
                  }
                }

                // Check if this looks like a real event
                if (title && title.length > 3) {
                  let parsedDate = null;

                  // Try to parse date from startDate attribute first
                  if (startDate) {
                    try {
                      parsedDate = new Date(startDate);
                      if (isNaN(parsedDate.getTime())) {
                        parsedDate = parsePolishDate(startDate);
                      }
                    } catch (e) {
                      parsedDate = parsePolishDate(startDate);
                    }
                  }

                  // If no valid date from attribute, try parsing text
                  if (!parsedDate && dateText) {
                    parsedDate = parsePolishDate(dateText);
                  }

                  // Include all events in the future
                  if (
                    parsedDate &&
                    parsedDate >= new Date().setHours(0, 0, 0, 0)
                  ) {
                    const event = {
                      id: `trojmiasto-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 9)}`,
                      title: cleanText(title),
                      date: parsedDate.toISOString().split("T")[0],
                      location: cleanText(location),
                      price: "Free",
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

                    if (!isDuplicate && isValidEvent(title, description)) {
                      events.push(event);
                      console.log(
                        `📝 Added event: ${event.title} on ${event.date} at ${event.location}`,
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
