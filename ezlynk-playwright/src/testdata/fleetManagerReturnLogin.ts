import { FLEET_MANAGER_PORTAL_CHOOSER } from './fleetManagerPortalChooser.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900056-002';

/**
 * Строит Email флит-менеджера кейса: {{MAIL_LOCAL}}+aa900056-fm-r<повтор>[-N]-<метка прогона> на домене ящика IMAP
 * (письма стенда на MAIL_DOMAIN не доходят до ящика IMAP — та же подстановка, что в AA-900050/AA-900056-001).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес флит-менеджера кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900056-fm-r${repeat}${suffix}`);
}

/** Данные кейса AA-900056-002: повторный вход флит-менеджера открывает портал флит-менеджера без онбординга. */
export const FLEET_MANAGER_RETURN_LOGIN = {
  caseId: CASE_ID,
  title: 'Повторный вход флит-менеджера в браузере открывает портал флит-менеджера без онбординга',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин флит-менеджера регистрируется на адресе MAIL_IMAP_USER с меткой ' +
          '+aa900056-fm-r<повтор>[-N]-<метка прогона> вместо {{MAIL_LOCAL}}+aa900056-fm@{{MAIL_DOMAIN}}: ' +
          'письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, а логин нужен новый в каждом прогоне.',
      },
    ],
  },
  buildEmail,
  readEnv: FLEET_MANAGER_PORTAL_CHOOSER.readEnv,
  /** Таймаут теста: регистрация, письмо по IMAP, выбор портала флит-менеджера, выход и повторный вход. */
  testTimeoutMs: 480_000,
  /** Ожидание загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  routes: {
    login: '/account/login',
  },
  /** Cookie профиля браузера, в которой стенд помнит последний портал. */
  signHistoryCookie: 'SignHistory',
  texts: {
    loginHeader: /log in to ez lynk/i,
  },
  /** Адрес страницы выбора портала. */
  onboardingUrl: /\/wp\/onboarding(\?|$)/,
  /** Адрес страницы "Logs" портала флит-менеджера (с параметрами сортировки). */
  logsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Заголовок портала флит-менеджера: " FLEET MANAGER ". */
  fleetManagerPortalTitle: /^\s*fleet manager\s*$/i,
  /** Класс активного пункта боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    noChooser: '3.1 Страница выбора портала не отображается.',
    logs: '3.2 Открывается ранее выбранный портал флит-менеджера на странице "Logs".',
  },
};
