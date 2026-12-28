import lessons from "../courses/lessons.json";
import type { SiteLanguageCode } from "../site-language";
import type { StudyProgress } from "./study-copy";

type RecordBase = { current: string | null; completed: string[]; updatedAt: number | null };
export type AppProgress = RecordBase & { step: number | null };
export type StudentProgress = {
  studyAccess?: boolean;
  study?: StudyProgress;
  gelAccess?: boolean;
  gelStudy?: StudyProgress;
  modelingAccess?: boolean;
  modelingStudy?: StudyProgress;
  strengtheningAccess?: boolean;
  strengtheningStudy?: StudyProgress;
  progress?: AppProgress;
  learning?: RecordBase & { level: string };
  devices?: number;
};

// Keep the two sources intact. Course order also excludes unrecognised lesson IDs.
export function completedLessons({ learning, progress }: StudentProgress) {
  const marked = new Set([...(learning?.completed ?? []), ...(progress?.completed ?? [])]);
  return lessons.filter(lesson => marked.has(lesson.id)).map(lesson => lesson.id);
}

const en = {
  title: "My progress", refresh: "Refresh", refreshed: "Progress updated", failed: "Could not refresh progress. Try again.",
  total: "Completed lessons", manual: "Instructor records", app: "App progress", empty: "No progress synced yet.",
  current: "Current lesson", step: "Step", updated: "Updated", level: "Instructor-assessed level",
  beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced", unknown: "Not assessed yet",
  link: "Connect the app", verify: "Verify your email to connect the app.", devices: "Connected devices",
  help: "Use the new app version with Sync. Paste the code there on your own device to sync your progress.",
  generate: "Get a one-time code", label: "One-time code", privacy: "Keep this code private. It is valid for 10 minutes.",
  expires: "Valid until", expired: "Code expired. Request another one.", copy: "Copy code", copied: "Code copied", select: "Select and copy the code manually.",
  unlink: "Disconnect all devices", confirm: "Disconnect all devices and cancel the code? Saved progress will be kept.",
  done: "Devices disconnected. Your progress is saved.",
};
export const progressCopy: Record<SiteLanguageCode, typeof en> = {
  en,
  ru: {
    title: "Мой прогресс", refresh: "Обновить", refreshed: "Прогресс обновлён", failed: "Не удалось обновить прогресс. Попробуйте ещё раз.",
    total: "Пройдено уроков", manual: "Отметки преподавателя", app: "Прогресс в приложении", empty: "Данные из приложения пока не поступали.",
    current: "Текущий урок", step: "Шаг", updated: "Обновлено", level: "Уровень по оценке преподавателя",
    beginner: "Начальный", intermediate: "Средний", advanced: "Продвинутый", unknown: "Ещё не оценён",
    link: "Подключить приложение", verify: "Чтобы подключить приложение, подтвердите почту.", devices: "Подключено устройств",
    help: "Нужна новая версия приложения с разделом «Синхронизация». Вставьте код в этом разделе на своём устройстве, чтобы сохранять прогресс.",
    generate: "Получить одноразовый код", label: "Одноразовый код", privacy: "Никому не передавайте код. Он действует 10 минут.",
    expires: "Действует до", expired: "Срок действия кода истёк. Запросите новый.", copy: "Скопировать код", copied: "Код скопирован", select: "Выделите и скопируйте код вручную.",
    unlink: "Отключить все устройства", confirm: "Отключить все устройства и аннулировать код? Сохранённый прогресс останется в кабинете.",
    done: "Устройства отключены. Прогресс сохранён.",
  },
  es: {
    title: "Mi progreso", refresh: "Actualizar", refreshed: "Progreso actualizado", failed: "No se pudo actualizar el progreso. Inténtalo de nuevo.",
    total: "Lecciones completadas", manual: "Registro de la instructora", app: "Progreso en la aplicación", empty: "Aún no se han sincronizado datos.",
    current: "Lección actual", step: "Paso", updated: "Actualizado", level: "Nivel según la instructora",
    beginner: "Inicial", intermediate: "Intermedio", advanced: "Avanzado", unknown: "Aún sin evaluar",
    link: "Conectar la aplicación", verify: "Verifica tu correo para conectar la aplicación.", devices: "Dispositivos conectados",
    help: "Necesitas la nueva versión de la aplicación con la sección «Sincronización». Pega allí el código en tu dispositivo para guardar tu progreso.",
    generate: "Obtener código de un solo uso", label: "Código de un solo uso", privacy: "No compartas el código con nadie. Es válido durante 10 minutos.",
    expires: "Válido hasta", expired: "El código ha caducado. Solicita otro.", copy: "Copiar código", copied: "Código copiado", select: "Selecciona y copia el código manualmente.",
    unlink: "Desconectar todos los dispositivos", confirm: "¿Desconectar todos los dispositivos y cancelar el código? Se conservará el progreso guardado.",
    done: "Dispositivos desconectados. Se ha guardado el progreso.",
  },
  uk: {
    title: "Мій прогрес", refresh: "Оновити", refreshed: "Прогрес оновлено", failed: "Не вдалося оновити прогрес. Спробуйте ще раз.",
    total: "Пройдено уроків", manual: "Позначки викладача", app: "Прогрес у застосунку", empty: "Дані із застосунку ще не надходили.",
    current: "Поточний урок", step: "Крок", updated: "Оновлено", level: "Рівень за оцінкою викладача",
    beginner: "Початковий", intermediate: "Середній", advanced: "Просунутий", unknown: "Ще не оцінено",
    link: "Підключити застосунок", verify: "Щоб підключити застосунок, підтвердьте пошту.", devices: "Підключено пристроїв",
    help: "Потрібна нова версія застосунку з розділом «Синхронізація». Вставте код у цьому розділі на своєму пристрої, щоб зберігати прогрес.",
    generate: "Отримати одноразовий код", label: "Одноразовий код", privacy: "Нікому не передавайте код. Він діє 10 хвилин.",
    expires: "Дійсний до", expired: "Термін дії коду минув. Запросіть новий.", copy: "Скопіювати код", copied: "Код скопійовано", select: "Виділіть і скопіюйте код вручну.",
    unlink: "Відключити всі пристрої", confirm: "Відключити всі пристрої та скасувати код? Збережений прогрес залишиться в кабінеті.",
    done: "Пристрої відключено. Прогрес збережено.",
  },
};
