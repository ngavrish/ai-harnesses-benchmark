import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900050-001';

/**
 * Читает обязательную переменную окружения (значение берётся из .env через гейт).
 * @param name — Имя переменной.
 * @returns Значение переменной.
 */
function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

/**
 * Строит Email нового пользователя кейса: {{MAIL_LOCAL}}+aa900050-new-r<повтор>[-N]-<метка прогона>
 * на домене ящика IMAP. Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой»
 * на домене MAIL_IMAP_USER приходят в тот же ящик (подготовка, context/README). Повтор входит в адрес:
 * иначе повторы теста в одном воркере получили бы уже входивший логин. Суффикс -N (с 2) — запасные адреса.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес нового пользователя.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900050-new-r${repeat}${suffix}`);
}

/** Данные кейса AA-900050-001: первый вход нового пользователя без аккаунтов открывает выбор портала. */
export const NEW_USER_PORTAL_CHOOSER = {
  caseId: CASE_ID,
  title: 'Первый вход нового пользователя без аккаунтов открывает страницу выбора портала',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900050-new-r<повтор>[-N]-<метка прогона> ' +
          'в отдельном контексте браузера; шаги идут в новом контексте, где пользователь не входил.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Сколько адресов перебирать в поисках свободного. */
  maxEmailAttempts: 5,
  /** Таймаут теста: регистрация, письмо подтверждения по IMAP и вход. */
  testTimeoutMs: 420_000,
  /** Ожидание перехода после входа и загрузки страниц стенда. */
  navigationTimeoutMs: 60_000,
  routes: {
    login: '/account/login',
    portal: '/wp/',
  },
  /** Адрес страницы выбора портала. */
  portalChooserUrl: /\/wp\/onboarding(?:[?#]|$)/,
  loginCodes: { unknownEmail: '401.0.10' },
  texts: {
    loginHeader: 'LOG IN TO EZ LYNK',
    technician: 'TECHNICIAN',
    fleetManager: 'FLEET MANAGER',
    accessNow: 'Access now',
    logOut: 'Log out',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalChooser: '3.1 Открывается страница выбора портала.',
    technician: '3.2 На странице отображается блок "TECHNICIAN" с кнопкой "Access now".',
    fleetManager: '3.3 На странице отображается блок "FLEET MANAGER" с кнопкой "Access now".',
  },
};
