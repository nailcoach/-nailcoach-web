import type { SiteLanguageCode } from "./site-language";

const defaultNavigationLabels = {
  home: "Home",
  about: "About Irina",
  courses: "Courses",
  mentor: "AI Mentor",
  pricing: "Pricing",
  contacts: "Contacts",
  login: "Account",
  brand: "Nail Coach AI — Irina Klapsha home",
  mainNav: "Main navigation",
  language: "Language preference",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  siteMenu: "Site menu",
  mobileNav: "Mobile navigation",
};

type NavigationLabels = typeof defaultNavigationLabels;

export const navigationLabels = {
  en: defaultNavigationLabels,
  ru: {
    home: "Главная",
    about: "Об Ирине",
    courses: "Курсы",
    mentor: "ИИ-наставник",
    pricing: "Тарифы",
    contacts: "Контакты",
    login: "Кабинет",
    brand: "Nail Coach AI — Ирина Клапша, на главную",
    mainNav: "Основная навигация",
    language: "Выбор языка",
    openMenu: "Открыть меню",
    closeMenu: "Закрыть меню",
    siteMenu: "Меню сайта",
    mobileNav: "Мобильная навигация",
  },
  uk: {
    home: "Головна",
    about: "Про Ірину",
    courses: "Курси",
    mentor: "ШІ-наставник",
    pricing: "Тарифи",
    contacts: "Контакти",
    login: "Кабінет",
    brand: "Nail Coach AI — Ірина Клапша, на головну",
    mainNav: "Основна навігація",
    language: "Вибір мови",
    openMenu: "Відкрити меню",
    closeMenu: "Закрити меню",
    siteMenu: "Меню сайту",
    mobileNav: "Мобільна навігація",
  },
  es: {
    home: "Inicio",
    about: "Sobre Irina",
    courses: "Cursos",
    mentor: "Mentor de IA",
    pricing: "Precios",
    contacts: "Contacto",
    login: "Cuenta",
    brand: "Nail Coach AI — Irina Klapsha, ir al inicio",
    mainNav: "Navegación principal",
    language: "Preferencia de idioma",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar menú",
    siteMenu: "Menú del sitio",
    mobileNav: "Navegación móvil",
  },
} satisfies Record<SiteLanguageCode, NavigationLabels>;

export function sectionTitles(code: SiteLanguageCode): Record<string, string> {
  const labels = navigationLabels[code];
  return {
    "ai-mentor": labels.mentor,
    pricing: labels.pricing,
    reviews: { en: "Reviews", es: "Reseñas", ru: "Отзывы", uk: "Відгуки" }[code],
    contacts: labels.contacts,
    login: labels.login,
  };
}
