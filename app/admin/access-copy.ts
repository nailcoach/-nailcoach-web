import type { SiteLanguageCode } from "../site-language";

const en = {
  title: "Private lessons on the website",
  owner: "Owner", open: "Access active", paused: "Access paused", closed: "No access", unknown: "Status unavailable",
  pause: "Pause access", resume: "Restore access",
  pauseQuestion: "Pause access to all private lessons for this student?",
  resumeQuestion: "Restore this student’s previous access to private lessons?",
  pauseNote: "The next request to open a lesson or save a step will be blocked. The account and saved progress will be kept.",
  resumeNote: "The student can continue from the last saved step. Their account permissions stay the same.",
  pausedOk: "Access paused. Saved progress is intact.", openOk: "Access restored. The student can continue.",
  check: "Refresh the list to check the current status before making changes.",
};
export const accessCopy: Record<SiteLanguageCode, typeof en> = {
  en,
  ru: {
    title: "Закрытые уроки на сайте",
    owner: "Владелец", open: "Доступ открыт", paused: "Доступ на паузе", closed: "Нет доступа", unknown: "Статус недоступен",
    pause: "Приостановить доступ", resume: "Вернуть доступ",
    pauseQuestion: "Приостановить доступ ко всем закрытым урокам для этого ученика?",
    resumeQuestion: "Вернуть ученику прежний доступ к закрытым урокам?",
    pauseNote: "На паузе ученик не сможет открыть урок или сохранить следующий шаг. Аккаунт и уже сохранённый прогресс останутся.",
    resumeNote: "Ученик сможет продолжить с последнего сохранённого шага. Роль в аккаунте останется прежней.",
    pausedOk: "Доступ приостановлен. Прогресс сохранён.", openOk: "Доступ восстановлен. Ученик может продолжить занятия.",
    check: "Обновите список, чтобы проверить статус перед изменениями.",
  },
  es: {
    title: "Lecciones privadas en la web",
    owner: "Propietario", open: "Acceso activo", paused: "Acceso en pausa", closed: "Sin acceso", unknown: "Estado no disponible",
    pause: "Pausar el acceso", resume: "Restablecer el acceso",
    pauseQuestion: "¿Quieres pausar el acceso de este estudiante a todas las lecciones privadas?",
    resumeQuestion: "¿Quieres restablecer el acceso anterior de este estudiante a las lecciones privadas?",
    pauseNote: "Durante la pausa no se podrán abrir lecciones ni guardar el siguiente paso. Se conservarán la cuenta y el progreso guardado.",
    resumeNote: "El estudiante podrá continuar desde el último paso guardado. Su rol seguirá siendo el mismo.",
    pausedOk: "Acceso en pausa. Se ha conservado el progreso.", openOk: "Acceso restablecido. El estudiante ya puede continuar.",
    check: "Actualiza la lista para comprobar el estado actual antes de hacer cambios.",
  },
  uk: {
    title: "Закриті уроки на сайті",
    owner: "Власник", open: "Доступ відкрито", paused: "Доступ призупинено", closed: "Немає доступу", unknown: "Статус недоступний",
    pause: "Призупинити доступ", resume: "Відновити доступ",
    pauseQuestion: "Призупинити доступ до всіх закритих уроків для цього учня?",
    resumeQuestion: "Повернути учневі попередній доступ до закритих уроків?",
    pauseNote: "Під час паузи учень не зможе відкрити урок або зберегти наступний крок. Обліковий запис і збережений прогрес залишаться.",
    resumeNote: "Учень зможе продовжити з останнього збереженого кроку. Роль в обліковому записі залишиться без змін.",
    pausedOk: "Доступ призупинено. Прогрес збережено.", openOk: "Доступ відновлено. Учень може продовжити навчання.",
    check: "Оновіть список, щоб перевірити поточний статус перед змінами.",
  },
};
