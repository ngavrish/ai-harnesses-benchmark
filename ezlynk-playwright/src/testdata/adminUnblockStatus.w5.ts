import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900026-001';

/**
 * Данные кейса AA-900026-001: администратор меняет статус заблокированного пользователя на "Active"
 * через поиск по полному Email; пользователь входит в ранее выбранный портал техника.
 */
export const ADMIN_UNBLOCK_STATUS = {
  caseId: CASE_ID,
  title:
    'Администратор меняет статус заблокированного пользователя на "Active" через поиск по полному Email',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'на домене MAIL_IMAP_USER с меткой +aa900026[-N]-<метка прогона>; "Name displayed" — ' +
          '"AA-900026 tech <метка прогона>" (метка прогона по context/README).',
      },
      {
        type: 'customer-decision',
        description:
          '07.12.2026: верно поведение стенда. 13.2 — вход администратора в том же браузере перезаписывает ' +
          'cookie SignHistory, поэтому вход пользователя открывает выбор портала /wp/onboarding с блоком TECHNICIAN.',
      },
    ],
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return {
      name: createRunName('AA-900026 tech'),
      phone: '+12025550126',
    };
  },
  emailTag: 'aa900026',
  wrongPassword: 'Wrong900026!',
  texts: {
    /** Заголовок результатов поиска: "Search result for “<Email>”". */
    searchHeaderPrefix: 'Search result for “',
    searchHeaderSuffix: '”',
    firmwareVersions: /^\s*Firmware Versions\s*$/,
    active: 'Active',
    /** Видимое поле поиска непрозрачно; до нажатия на лупу у него opacity 0. */
    visibleOpacity: '1',
  },
  routes: {
    firmware: /\/wp\/firmware\/history(\/|\?|$)/,
    search: /\/wp\/search\?query=/,
    /** Решение заказчика 07.12.2026: после входа администратора в том же браузере открывается выбор портала. */
    onboarding: /\/wp\/onboarding(\/|\?|$)/,
  },
  /** Ожидание окончания анимации появления поля поиска. */
  searchFieldWaitMs: 5_000,
  api: {
    /** Выбор "Active" снимает блокировку: PUT /api/admin/user/{id}/unlock. */
    unlock: /\/api\/admin\/user\/[^/]+\/unlock/,
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    firmware: '3.1 Открывается портал администратора и страница "Firmware Versions".',
    searchField: '4.1 Отображается поле поиска пользователя.',
    searchHeader:
      '6.1 Открывается страница, заголовок которой состоит из "Search result for “", фактического Email ' +
      'пользователя и закрывающей кавычки "”".',
    statusBlocked:
      '6.2 На странице отображается поле "Status" с дропдауном; текущий статус равен "Blocked".',
    statusActive: '8.1 Статус пользователя изменяется с "Blocked" на "Active".',
    session: '13.1 Создаётся аутентифицированная сессия пользователя.',
  },
};
