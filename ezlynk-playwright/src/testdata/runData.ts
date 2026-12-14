/**
 * Метка прогона: вариант харнеса, время старта процесса (base36) и PID. Одна на процесс воркера
 * Playwright, поэтому у параллельных воркеров и у повторных прогонов она разная, а внутри теста —
 * одна и та же (создание и Cleanup находят одну и ту же сущность).
 */
const RUN_TAG = `${(process.env.BENCH_VARIANT || 'local').toLowerCase().replace(/[^a-z0-9-]/gu, '-')}-${Date.now().toString(36)}${process.pid.toString(36)}`;

/**
 * Читает метку прогона для имён данных, которые создаёт тест.
 * @returns Метка вида <вариант>-<время><pid>, например speckit-mx7c824s1a2b.
 */
export function readRunTag(): string {
  return RUN_TAG;
}

/**
 * Хвост имени с меткой прогона любого варианта харнеса (speckit, regression, mercdev, local, …) и,
 * возможно, номером повтора: " <вариант>-<время><pid>[-rN]". Им отличают данные параллельных прогонов
 * от общих данных стенда.
 */
export const RUN_NAME_SUFFIX = /\s[a-z][a-z0-9]*(?:-[a-z0-9]+)*-[a-z0-9]{10,}(?:-r\d+)?$/u;

/**
 * Строит имя создаваемой тестом сущности (профиль, папка, конфигурация, файл, компания и т. п.):
 * имя из кейса плюс метка прогона. Такие имена не пересекаются между воркерами и прогонами.
 * @param name Имя из данных кейса, например "AA-900480 copy".
 * @returns Имя вида "AA-900480 copy speckit-mx7c824s1a2b".
 */
export function createRunName(name: string): string {
  return `${name} ${RUN_TAG}`;
}

/**
 * Строит plus-адрес общего ящика IMAP для логина или письма, которое создаёт тест:
 * <ящик>+<метка кейса>-<метка прогона>@<домен ящика>. Стенд не даёт зарегистрировать логин повторно,
 * поэтому адрес обязан быть новым в каждом прогоне.
 * @param tag Метка кейса, например aa900025 или aa900824-emp.
 * @returns Адрес на домене MAIL_IMAP_USER.
 */
export function createRunEmail(tag: string): string {
  const [local, domain] = (process.env.MAIL_IMAP_USER ?? '').split('@');
  if (!local || !domain) throw new Error('Не задан MAIL_IMAP_USER');
  return `${local}+${tag}-${RUN_TAG}@${domain}`;
}

/**
 * Проверяет, что имя создано текущим прогоном (для Cleanup: удалять только свои сущности).
 * @param name Имя сущности на стенде.
 * @returns true, если имя заканчивается меткой текущего прогона.
 */
export function isRunName(name: string): boolean {
  return name.trim().endsWith(RUN_TAG);
}
