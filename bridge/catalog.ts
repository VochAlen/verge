import type { Api } from "./api.js";

/** Sources that need no key. Each address was tried before it was put here. */
export interface Ready {
  id: string;
  name: { en: string; me: string };
  /** What the model is told, so that it finds the right one among many. */
  about: string;
  /** Beginnings of words that a question about it has, in both languages. */
  words: string;
  url: string;
  idea: { en: string; me: string };
}

export const CATALOG: Ready[] = [
  { id: "weather", words: "vrijem prognoz temperatur kiš snijeg snig vjetar oblač stepen toplij najtoplij hladnij najhladnij sunčan weather forecast rain snow wind temperature warmer warmest colder coldest hotter hottest sunny", name: { en: "Weather forecast", me: "Vremenska prognoza" }, about: "Weather now and for up to 16 days, any place on earth by coordinates: temperature, rain, snow, wind, sunrise. With current=, hourly= or daily=, e.g. current=temperature_2m,wind_speed_10m",
    url: "https://api.open-meteo.com/v1/forecast?latitude=42.43&longitude=18.70&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&timezone=auto", idea: { en: "Will it rain in Tivat tomorrow?", me: "Hoće li sjutra u Tivtu padati kiša?" } },
  { id: "sea", words: "more mora moru talas valov waves sea swim kupanj", name: { en: "Sea", me: "More" }, about: "The sea now and in the coming days, by coordinates: wave height, sea temperature. Without values on land.",
    url: "https://marine-api.open-meteo.com/v1/marine?latitude=42.40&longitude=18.60&current=wave_height,sea_surface_temperature&daily=wave_height_max&timezone=auto", idea: { en: "How warm is the sea near Tivat?", me: "Kolika je temperatura mora kod Tivta?" } },
  { id: "air", words: "vazduh zrak zagađ polen air pollut pollen pm10 pm2", name: { en: "Air quality", me: "Kvalitet vazduha" }, about: "Air quality now, by coordinates: european_aqi, pm10, pm2_5, ozone, uv_index, pollen",
    url: "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=42.43&longitude=18.70&current=european_aqi,pm10,pm2_5&timezone=auto", idea: { en: "How clean is the air in Podgorica?", me: "Kakav je vazduh u Podgorici?" } },
  { id: "places", words: "visin nadmorsk koordinat altitude elevation coordinates", name: { en: "Places", me: "Mjesta" }, about: "Finds a town or place by name: coordinates, height above the sea, population, country, time zone. Use it when coordinates are not known for sure.",
    url: "https://geocoding-api.open-meteo.com/v1/search?name=Kotor&count=3&language=en&format=json", idea: { en: "How high does Žabljak lie?", me: "Na kojoj visini je Žabljak?" } },
  { id: "currency", words: "kurs valut dolar eur funt frank currency exchange dollar pound", name: { en: "Exchange rates", me: "Kursna lista" }, about: "Exchange rates of currencies, today or on a day. rate = how much of quote you get for 1 base. Without a date it is the newest. Only for another day add date=YYYY-MM-DD",
    url: "https://api.frankfurter.dev/v2/rates?base=EUR", idea: { en: "How many dollars is 1 euro?", me: "Koliko dolara vrijedi 1 euro?" } },
  { id: "earthquakes", words: "zemljotres potres trus earthquake quake seism", name: { en: "Earthquakes", me: "Zemljotresi" }, about: "Earthquakes in the world of magnitude 4.5 and more in the past 7 days, up to this moment: mag, place, time. Also for the present week. For the past day use 4.5_day.geojson, for the past month 4.5_month.geojson",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson", idea: { en: "What was the strongest earthquake this week?", me: "Koji je bio najjači zemljotres ove sedmice?" } },
  { id: "countries", words: "stanovni people bdp inflacij nezaposlen population gdp inflation unemployment", name: { en: "Countries in numbers", me: "Države u brojkama" }, about: "World Bank figures by country and year. Three-letter country code and indicator in the path: SP.POP.TOTL population, NY.GDP.PCAP.CD GDP per person in US dollars, FP.CPI.TOTL.ZG inflation in percent, SP.DYN.LE00.IN life expectancy, SL.UEM.TOTL.ZS unemployment in percent. Newest year first.",
    url: "https://api.worldbank.org/v2/country/MNE/indicator/SP.POP.TOTL?format=json&per_page=10", idea: { en: "How many people live in Montenegro?", me: "Koliko stanovnika ima Crna Gora?" } },
  { id: "tech-news", words: "hacker tehnološk tech news", name: { en: "Tech news", me: "Tehnološke vijesti" }, about: "Stories on Hacker News: search by query, with points, comments and date. search_by_date gives the newest first.",
    url: "https://hn.algolia.com/api/v1/search?query=llm&tags=story&hitsPerPage=10", idea: { en: "What is being said about small AI models?", me: "Šta se piše o malim AI modelima?" } },
  { id: "npm", words: "npm paket package", name: { en: "npm packages", me: "npm paketi" }, about: "Search for JavaScript packages: name, version, description, date, downloads",
    url: "https://registry.npmjs.org/-/v1/search?text=schema&size=10", idea: { en: "Which npm packages check data?", me: "Koji npm paketi provjeravaju podatke?" } },
];

/** Which of the sources above a connected API is. Those of Open-Meteo are told apart by the whole address. */
export const readyOf = (a: Pick<Api, "url">): Ready | undefined => CATALOG.find((c) => c.url === a.url || (new URL(c.url).host === new URL(a.url).host && !/open-meteo/.test(a.url)));
