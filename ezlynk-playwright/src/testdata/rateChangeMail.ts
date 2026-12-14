/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900096-001';
const PROFILE_NAME = 'AAT-REAL ECMTCM public';

/** Данные кейса AA-900096-001: письмо технику B о смене рейт-тега расшаренного профиля. */
export const RATE_CHANGE_MAIL = {
  caseId: CASE_ID,
  title:
    'Изменение рейт-тега расшаренного профиля отправляет технику B письмо со старым и новым рейт-тегом @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Шара технику B проверяется и при отсутствии создаётся через окно "My shared ECU profiles" ' +
          'записи техника B на странице "SHARED BY ME", а не через визард "Share with technician".',
      },
      {
        type: 'prep-substitution',
        description:
          'По уточнению заказчика ссылка шага 3 — кнопка "Open EZ LYNK web app", которая открывает ' +
          'страницу шары техника A для Cal ID; Cleanup удаляет только письма этого прогона.',
      },
    ],
  },
  readEnv: readRequiredEnv,
  calId: 'F_SUPERDUTY_1112_67LCA',
  profileName: PROFILE_NAME,
  initialRate: 'Unrated',
  newRate: 'Rate A',
  /**
   * Тема письма по уточнению заказчика.
   * @param companyName — Имя компании техника A ("Name displayed").
   * @returns Ожидаемая тема.
   */
  buildSubject(companyName: string): string {
    return `${PROFILE_NAME} profile shared with you by ${companyName} moved to a new share`;
  },
  /** Окончание темы писем о смене рейт-тега. */
  subjectTail: 'moved to a new share',
  buttonText: 'Open EZ LYNK web app',
  contactsLead: 'If you have questions, please contact',
  nameDisplayedLabel: 'Name displayed',
  /** Страница шары техника A для Cal ID у техника B. */
  sharePageUrl: /\/wp\/sharing\/withme\/\d+\/calId\b/,
  /** Телефон техника A на время кейса (задаёт подготовка AA-900095). */
  contactPhone: '+12025550195',
  mail: {
    waitMs: 300_000,
    pollIntervalMs: 10_000,
  },
  pageLoadTimeoutMs: 60_000,
  testTimeoutMs: 1_200_000,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    mailReceived: '1.1 Техник B получает письмо об изменении рейт-тега.',
    replyTo: '2.1 В "Reply-To" письма указан support email техника A.',
    rates:
      '2.2 В письме указан профиль "AAT-REAL ECMTCM public" со старым рейт-тегом "Unrated" и новым рейт-тегом "Rate A".',
    contacts:
      '2.3 В контактах техника A указан support email и телефон (переключатель "Display phone in emails" включён).',
  },
};
