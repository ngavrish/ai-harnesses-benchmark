import { readRunTag } from './runData.js';

const CASE_ID = 'AA-900023-002';
const HOUR_MS = 3_600_000;

/** Данные кейса AA-900023-002: через 24 часа статус "Blocked" автоматически меняется на "Active". */
export const BLOCK_EXPIRY = {
  caseId: CASE_ID,
  title: 'Через 24 часа статус пользователя автоматически меняется с "Blocked" на "Active"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'на домене MAIL_IMAP_USER с меткой +aa900023-2[-N]-<метка прогона>; "Name displayed" — ' +
          '"AA-900023-2 tech <метка прогона>" (метка прогона по context/README).',
      },
    ],
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return {
      name: `AA-900023-2 tech ${readRunTag()}`,
      phone: '+12025550123',
    };
  },
  emailTag: 'aa900023-2',
  wrongPassword: 'Wrong900023-2!',
  /** Длительность блокировки по требованию AA-900023#R-006. */
  blockDurationMs: 24 * HOUR_MS,
  /** Запас на период фоновой задачи стенда, снимающей блокировку. */
  expiryGraceMs: HOUR_MS,
  /** Интервал опроса статуса в админке во время ожидания. */
  statusPollIntervalMs: 600_000,
  /** Тайм-аут теста: подготовка, 24 часа ожидания, запас и повторный вход. */
  testTimeoutMs: 26 * HOUR_MS,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    statusActive:
      '1.1 После истечения 24 часов статус пользователя автоматически изменяется с "Blocked" на "Active".',
    loginForm:
      '2.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    session: '4.1 Создаётся аутентифицированная сессия пользователя.',
  },
};
