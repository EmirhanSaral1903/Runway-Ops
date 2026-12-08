export const LOCALES = ["en", "tr"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

const en = {
  meta: {
    title: "Runway Ops — Airport operations dashboard",
    description:
      "Live wind, active runway selection, runway diagrams and aircraft performance for airports worldwide.",
  },
  nav: {
    language: "Language",
    home: "Home",
  },
  home: {
    tagline: "Airport operations dashboard",
    headline: "Which runway is in use — and why?",
    intro:
      "Search any airport to see its runways, live METAR weather, headwind and crosswind components, and the recommended runway for current conditions.",
    featured: "Popular airports",
    stats: "{airports} airports · {runways} runways",
  },
  search: {
    placeholder: "Search ICAO, IATA, airport or city…",
    noResults: "No airports found",
    label: "Search airports",
  },
  airport: {
    elevation: "Elevation",
    runways: "Runways",
    type: { large_airport: "Large airport", medium_airport: "Medium airport" },
    back: "Back to search",
    notFound: "Airport not found",
    notFoundBody: "We couldn't find an airport with code {code}.",
  },
  weather: {
    title: "Current weather",
    unavailable: "No METAR available for this airport.",
    error: "Couldn't load weather data.",
    loading: "Loading weather…",
    wind: "Wind",
    calm: "Calm",
    variable: "Variable",
    gusting: "gusting {gust} kt",
    temperature: "Temp / dew point",
    qnh: "QNH",
    visibility: "Visibility",
    clouds: "Clouds",
    observed: "Observed {time}",
    raw: "Raw METAR",
    refresh: "Refresh",
  },
  runways: {
    title: "Runway analysis",
    recommended: "Recommended",
    parallel: "Parallel",
    inUse: "Same direction",
    recommendedFor: "Recommended runway",
    calmNote: "Wind is calm — the longest runway is preferred.",
    noneWithinLimits: "No runway is within the wind limits. Operations may be restricted.",
    end: "Runway",
    heading: "Heading",
    length: "Length",
    headwind: "Headwind",
    tailwind: "Tailwind",
    crosswind: "Crosswind",
    fromLeft: "L",
    fromRight: "R",
    surface: "Surface",
    limits: "Limits: crosswind {xw} kt, tailwind {tw} kt",
    outOfLimits: "Out of limits",
    width: "Width",
    lighted: "Lighted",
  },
  map: {
    title: "Airport map",
    diagram: "Runway diagram",
    windFrom: "Wind from {dir}°",
  },
  traffic: {
    title: "Live traffic",
    nearby: "{n} aircraft within 25 NM",
    loading: "Loading live traffic…",
    error: "Live traffic is unavailable right now.",
    none: "No aircraft nearby right now.",
    source: "ADS-B: {source} · {time}",
    observed: "Observed runway use",
    arrivals: "{n} arr",
    departures: "{n} dep",
    agreement: {
      match: "Matches the wind-based recommendation",
      partial: "Partly matches the wind-based recommendation",
      mismatch: "Opposite to the wind-based recommendation",
      insufficient: "No arrivals or departures detected right now",
    },
    mismatchHint:
      "Controllers may pick a runway for noise abatement, traffic flow or a tailwind that is still within limits.",
    status: {
      arrival: "Approach {rwy} · {nm} NM",
      departure: "Departed {rwy}",
      rolling: "On runway {rwy}",
      ground: "On ground",
      airborne: "Airborne",
    },
    legend: {
      arrival: "Approach",
      departure: "Departure",
      rolling: "On runway",
      ground: "Ground",
      airborne: "Other",
    },
    columns: { callsign: "Callsign", type: "Type", altitude: "Altitude", speed: "Speed", status: "Status" },
  },
  footer: {
    data: "Data: OurAirports (public domain), aviationweather.gov METAR, ADS-B from adsb.lol (ODbL) and OpenSky Network.",
    disclaimer: "For educational use only — not for operational or navigational purposes.",
  },
};

export type Dictionary = typeof en;

const tr: Dictionary = {
  meta: {
    title: "Runway Ops — Havalimanı operasyon paneli",
    description:
      "Dünya genelindeki havalimanları için canlı rüzgar, aktif pist seçimi, pist diyagramları ve uçak performansı.",
  },
  nav: {
    language: "Dil",
    home: "Ana sayfa",
  },
  home: {
    tagline: "Havalimanı operasyon paneli",
    headline: "Hangi pist kullanılıyor — ve neden?",
    intro:
      "Herhangi bir havalimanını arayın; pistlerini, canlı METAR hava durumunu, karşı ve yan rüzgar bileşenlerini ve mevcut koşullar için önerilen pisti görün.",
    featured: "Popüler havalimanları",
    stats: "{airports} havalimanı · {runways} pist",
  },
  search: {
    placeholder: "ICAO, IATA, havalimanı veya şehir ara…",
    noResults: "Havalimanı bulunamadı",
    label: "Havalimanı ara",
  },
  airport: {
    elevation: "Rakım",
    runways: "Pistler",
    type: { large_airport: "Büyük havalimanı", medium_airport: "Orta ölçekli havalimanı" },
    back: "Aramaya dön",
    notFound: "Havalimanı bulunamadı",
    notFoundBody: "{code} koduna sahip bir havalimanı bulamadık.",
  },
  weather: {
    title: "Güncel hava durumu",
    unavailable: "Bu havalimanı için METAR bulunmuyor.",
    error: "Hava durumu verisi yüklenemedi.",
    loading: "Hava durumu yükleniyor…",
    wind: "Rüzgar",
    calm: "Sakin",
    variable: "Değişken",
    gusting: "hamle {gust} kt",
    temperature: "Sıcaklık / işba",
    qnh: "QNH",
    visibility: "Görüş",
    clouds: "Bulutlar",
    observed: "Gözlem {time}",
    raw: "Ham METAR",
    refresh: "Yenile",
  },
  runways: {
    title: "Pist analizi",
    recommended: "Önerilen",
    parallel: "Paralel",
    inUse: "Aynı yön",
    recommendedFor: "Önerilen pist",
    calmNote: "Rüzgar sakin — en uzun pist tercih edilir.",
    noneWithinLimits: "Hiçbir pist rüzgar limitleri içinde değil. Operasyonlar kısıtlanabilir.",
    end: "Pist",
    heading: "Yön",
    length: "Uzunluk",
    headwind: "Karşı rüzgar",
    tailwind: "Kuyruk rüzgarı",
    crosswind: "Yan rüzgar",
    fromLeft: "sol",
    fromRight: "sağ",
    surface: "Yüzey",
    limits: "Limitler: yan rüzgar {xw} kt, kuyruk rüzgarı {tw} kt",
    outOfLimits: "Limit dışı",
    width: "Genişlik",
    lighted: "Işıklı",
  },
  map: {
    title: "Havalimanı haritası",
    diagram: "Pist diyagramı",
    windFrom: "Rüzgar {dir}° yönünden",
  },
  traffic: {
    title: "Canlı trafik",
    nearby: "25 NM içinde {n} uçak",
    loading: "Canlı trafik yükleniyor…",
    error: "Canlı trafik şu anda alınamıyor.",
    none: "Şu anda yakında uçak yok.",
    source: "ADS-B: {source} · {time}",
    observed: "Gözlenen pist kullanımı",
    arrivals: "{n} iniş",
    departures: "{n} kalkış",
    agreement: {
      match: "Rüzgara göre yapılan öneriyle uyuşuyor",
      partial: "Rüzgara göre yapılan öneriyle kısmen uyuşuyor",
      mismatch: "Rüzgara göre yapılan önerinin tersi yönde",
      insufficient: "Şu anda iniş veya kalkış tespit edilmedi",
    },
    mismatchHint:
      "Hava trafik kontrolü pisti gürültü azaltma, trafik akışı ya da limit içindeki bir kuyruk rüzgarı nedeniyle seçebilir.",
    status: {
      arrival: "{rwy} yaklaşması · {nm} NM",
      departure: "{rwy} kalkışı",
      rolling: "{rwy} pistinde",
      ground: "Yerde",
      airborne: "Havada",
    },
    legend: {
      arrival: "Yaklaşma",
      departure: "Kalkış",
      rolling: "Pistte",
      ground: "Yerde",
      airborne: "Diğer",
    },
    columns: { callsign: "Çağrı kodu", type: "Tip", altitude: "İrtifa", speed: "Hız", status: "Durum" },
  },
  footer: {
    data: "Veri: OurAirports (kamu malı), aviationweather.gov METAR, ADS-B: adsb.lol (ODbL) ve OpenSky Network.",
    disclaimer: "Yalnızca eğitim amaçlıdır — operasyonel veya seyrüsefer amaçlı kullanılamaz.",
  },
};

export const dictionaries: Record<Locale, Dictionary> = { en, tr };

/** Replace {placeholders} in a translated string. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in values ? String(values[key]) : `{${key}}`,
  );
}
