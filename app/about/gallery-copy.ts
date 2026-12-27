import type { SiteLanguageCode } from "../site-language";
import type { FullCertificate } from "./full-certificate-collection";

function plural(code: "ru" | "uk", n: number, one: string, few: string, many: string) {
  const form = new Intl.PluralRules(code).select(n);
  return form === "one" ? one : form === "few" ? few : many;
}

export const galleryCopy = {
  en: {
    selected: "SELECTED ARCHIVE",
    professional: "Professional certifications",
    hint: "Tap any document to examine the original in full.",
    judging: "JUDGING IN THE USA",
    records: "Official judging records",
    events: "Los Angeles and New York were in-person events. Chicago was an online judging appointment.",
    open: (title: string) => `Open ${title} certificate`,
    openDocument: "OPEN DOCUMENT",
    openAll: "Open Irina’s full certificate collection",
    documents: (n: number) => n === 1 ? "DOCUMENT" : "DOCUMENTS",
    archive: "Complete certificate archive",
    collection: "Irina’s Full Certificate Collection",
    count: (n: number) => `${n} unique documents`,
    close: "Close certificate",
    previous: "Previous certificate",
    next: "Next certificate",
    navigation: "Certificate navigation",
  },
  ru: {
    selected: "ИЗБРАННОЕ ИЗ АРХИВА",
    professional: "Профессиональные сертификаты",
    hint: "Нажмите на документ, чтобы увидеть оригинал целиком.",
    judging: "СУДЕЙСТВО В США",
    records: "Судейские документы",
    events: "В Лос-Анджелесе и Нью-Йорке Ирина судила очно. На конкурсе в Чикаго она работала онлайн.",
    open: (title: string) => `Открыть сертификат «${title}»`,
    openDocument: "ОТКРЫТЬ ДОКУМЕНТ",
    openAll: "Открыть полную коллекцию сертификатов Ирины",
    documents: (n: number) => plural("ru", n, "ДОКУМЕНТ", "ДОКУМЕНТА", "ДОКУМЕНТОВ"),
    archive: "Полный архив сертификатов",
    collection: "Все сертификаты Ирины",
    count: (n: number) => `${n} ${plural("ru", n, "уникальный документ", "уникальных документа", "уникальных документов")}`,
    close: "Закрыть сертификат",
    previous: "Предыдущий сертификат",
    next: "Следующий сертификат",
    navigation: "Навигация по сертификатам",
    original: "Оригинал документа",
    number: (n: number, total: number) => `Сертификат ${n} из ${total}`,
    archiveAlt: (n: number, total: number) => `Архив сертификатов Ирины Клапши, документ ${n} из ${total}`,
    maiden: "Этот сертификат выдан на девичью фамилию Ирины — Savescul. Сейчас её зовут Ирина Клапша.",
    chicago: "Ирину назначили онлайн-судьёй. Эта карточка не подтверждает очное судейство в Чикаго.",
    qualification: "Профессиональная сертификация",
    design: "Углублённый курс дизайна",
    dates: ["25 сентября 2025 г.", "8 марта 2026 г.", "18 апреля 2026 г."],
    judgeAlt: (city: string, date: string) => `Сертификат официального судьи Global Talent Beauty Cup, выданный Ирине Клапше. ${city}, ${date}`,
    onlineAlt: "Объявление о назначении Ирины Клапши онлайн-судьёй Global Talent Beauty Cup в Чикаго в 2026 году",
    alt: (title: string, name: string, year: string) => `Сертификат «${title}» на имя ${name}${year && ", " + year + " г."}`,
  },
  uk: {
    selected: "ВИБРАНЕ З АРХІВУ",
    professional: "Професійні сертифікати",
    hint: "Натисніть на документ, щоб побачити оригінал повністю.",
    judging: "СУДДІВСТВО У США",
    records: "Суддівські документи",
    events: "У Лос-Анджелесі та Нью-Йорку Ірина судила очно. На конкурсі в Чикаго вона працювала онлайн.",
    open: (title: string) => `Відкрити сертифікат «${title}»`,
    openDocument: "ВІДКРИТИ ДОКУМЕНТ",
    openAll: "Відкрити повну колекцію сертифікатів Ірини",
    documents: (n: number) => plural("uk", n, "ДОКУМЕНТ", "ДОКУМЕНТИ", "ДОКУМЕНТІВ"),
    archive: "Повний архів сертифікатів",
    collection: "Усі сертифікати Ірини",
    count: (n: number) => `${n} ${plural("uk", n, "унікальний документ", "унікальні документи", "унікальних документів")}`,
    close: "Закрити сертифікат",
    previous: "Попередній сертифікат",
    next: "Наступний сертифікат",
    navigation: "Навігація сертифікатами",
    original: "Оригінал документа",
    number: (n: number, total: number) => `Сертифікат ${n} із ${total}`,
    archiveAlt: (n: number, total: number) => `Архів сертифікатів Ірини Клапші, документ ${n} із ${total}`,
    maiden: "Цей сертифікат видано на дівоче прізвище Ірини — Savescul. Зараз її звати Ірина Клапша.",
    chicago: "Ірину призначили онлайн-суддею. Ця картка не підтверджує очного суддівства в Чикаго.",
    qualification: "Професійна сертифікація",
    design: "Поглиблений курс дизайну",
    dates: ["25 вересня 2025 р.", "8 березня 2026 р.", "18 квітня 2026 р."],
    judgeAlt: (city: string, date: string) => `Сертифікат офіційної судді Global Talent Beauty Cup, виданий Ірині Клапші. ${city}, ${date}`,
    onlineAlt: "Оголошення про призначення Ірини Клапші онлайн-суддею Global Talent Beauty Cup у Чикаго у 2026 році",
    alt: (title: string, name: string, year: string) => `Сертифікат «${title}» на ім’я ${name}${year && ", " + year + " р."}`,
  },
  es: {
    selected: "SELECCIÓN DEL ARCHIVO",
    professional: "Certificaciones profesionales",
    hint: "Pulsa en un documento para ver el original completo.",
    judging: "JURADO EN EE. UU.",
    records: "Participación oficial como jurado",
    events: "Irina fue jurado presencial en Los Ángeles y Nueva York. En el concurso de Chicago participó en línea.",
    open: (title: string) => `Abrir el certificado «${title}»`,
    openDocument: "ABRIR DOCUMENTO",
    openAll: "Abrir la colección completa de certificados de Irina",
    documents: (n: number) => n === 1 ? "DOCUMENTO" : "DOCUMENTOS",
    archive: "Archivo completo de certificados",
    collection: "Todos los certificados de Irina",
    count: (n: number) => `${n} documentos únicos`,
    close: "Cerrar certificado",
    previous: "Certificado anterior",
    next: "Certificado siguiente",
    navigation: "Navegación por los certificados",
    original: "Documento original",
    number: (n: number, total: number) => `Certificado ${n} de ${total}`,
    archiveAlt: (n: number, total: number) => `Archivo de certificados de Irina Klapsha, documento ${n} de ${total}`,
    maiden: "Este certificado se expidió con el apellido de soltera de Irina, Savescul. Su nombre actual es Irina Klapsha.",
    chicago: "Irina fue designada como jurado en línea. Esta tarjeta no acredita su participación presencial en Chicago.",
    qualification: "Certificación profesional",
    design: "Formación avanzada en diseño",
    dates: ["25 de septiembre de 2025", "8 de marzo de 2026", "18 de abril de 2026"],
    judgeAlt: (city: string, date: string) => `Certificado de Irina Klapsha como jurado oficial de la Global Talent Beauty Cup. ${city}, ${date}`,
    onlineAlt: "Anuncio de la designación de Irina Klapsha como jurado en línea de la Global Talent Beauty Cup de Chicago en 2026",
    alt: (title: string, name: string, year: string) => `Certificado «${title}» a nombre de ${name}${year && ", " + year}`,
  },
};

export function localizeCertificate(
  certificate: FullCertificate,
  code: SiteLanguageCode,
  archive?: { position: number; total: number },
): FullCertificate {
  // Keep the original English captions and the wording of the maiden-name note.
  if (code === "en") return certificate;
  const copy = galleryCopy[code];
  const note = certificate.note ? copy.maiden : undefined;
  if (archive) {
    return {
      ...certificate,
      issuer: copy.archive,
      title: copy.number(archive.position, archive.total),
      alt: copy.archiveAlt(archive.position, archive.total),
      year: copy.original,
      note,
    };
  }
  switch (certificate.id) {
    case "judge-los-angeles-2025":
      return { ...certificate, year: copy.dates[0], alt: copy.judgeAlt("Los Angeles", copy.dates[0]) };
    case "judge-new-york-2026":
      return { ...certificate, year: copy.dates[1], alt: copy.judgeAlt("New York", copy.dates[1]) };
    case "judge-chicago-online-2026":
      return { ...certificate, year: copy.dates[2], alt: copy.onlineAlt, note: copy.chicago };
  }
  const year = certificate.year === "Professional certification" ? copy.qualification
    : certificate.year === "Advanced design training" ? copy.design : certificate.year;
  const alt = copy.alt(
    certificate.title,
    note ? "Irina Savescul" : "Irina Klapsha",
    /^\d{4}$/.test(year) ? year : "",
  );
  return { ...certificate, year, alt, note };
}
