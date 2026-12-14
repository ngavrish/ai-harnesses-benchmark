import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-901265-001';

/** Данные кейса AA-901265-001: все заявки пользователя отображаются отдельными строками. */
export const ADMIN_CCPA_USER_REQUESTS = {
  caseId: CASE_ID,
  title: 'Все заявки "Do Not Sell My Personal Info" пользователя отображаются отдельными строками',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Значение поля "Name" пользователя user_1 из кейса. */
  userName: 'AA-901265 user',
  /**
   * Значение поля "Email" пользователя user_1: plus-адрес "+aa901265" с номером повтора и меткой прогона —
   * заявки удалить нельзя, а других заявок с этим Email быть не должно.
   * @param repeatIndex — Номер повтора теста.
   * @returns Адрес для поля "Email".
   */
  createEmail(repeatIndex: number): string {
    return createRunEmail(`aa901265-r${repeatIndex}`);
  },
  /** Сколько раз user_1 отправляет форму перед кейсом. */
  requestsCount: 3,
  /** Публичная форма (на стенде путь начинается со строчной "do"). */
  routes: { ccpaForm: '/ccpa/doNotSellMyPersonalInformation' },
  api: { ccpaSubmit: '/api/ccpa', ccpaList: '/api/admin/ccpa' },
  submitButton: 'Submit',
  /** Индексы ячеек строки таблицы заявок: Date, Name, Email. */
  cells: { name: 1, email: 2 },
  formTimeoutMs: 60000,
  /** Ожидание подгрузки следующей страницы таблицы после прокрутки. */
  pageLoadTimeoutMs: 10000,
  /** Прокрутка колесом за один шаг подгрузки. */
  scrollStepPx: 3000,
  /** Сколько прокруток подряд без новых строк допустимо до ошибки. */
  scrollAttempts: 5,
  expected: '1.1 В таблице 3 строки пользователя user_1.',
};
