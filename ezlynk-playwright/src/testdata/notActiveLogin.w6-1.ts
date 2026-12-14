import { createRunName } from './runData.w5.js';

const CASE_ID = 'AA-900027-001';

/**
 * Данные кейса AA-900027-001: статус "Not active" блокирует авторизацию пользователя до возврата
 * статуса "Active" администратором.
 */
export const NOT_ACTIVE_LOGIN = {
  caseId: CASE_ID,
  title: 'Статус "Not active" блокирует авторизацию до возврата статуса "Active" администратором',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'на домене MAIL_IMAP_USER с меткой +aa900027[-N]-<метка прогона>; "Name displayed" — ' +
          '"AA-900027 tech <метка прогона>" (метка прогона по context/README).',
      },
      {
        type: 'customer-decision',
        description:
          '07.12.2026: верно поведение стенда. 27.2 — вход администратора в том же браузере перезаписывает ' +
          'cookie SignHistory, поэтому вход пользователя открывает выбор портала /wp/onboarding с блоком TECHNICIAN.',
      },
    ],
  },
  /** Данные формы "Fill in to complete the registration" из Preconditions. */
  get technician() {
    return {
      name: createRunName('AA-900027 tech'),
      phone: '+12025550127',
    };
  },
  emailTag: 'aa900027',
  texts: {
    searchHeaderPrefix: 'Search result for “',
    searchHeaderSuffix: '”',
    firmwareVersions: /^\s*Firmware Versions\s*$/,
    active: 'Active',
    notActive: 'Not active',
    activeStatus: /^\s*Active\s*$/,
    notActiveStatus: /^\s*Not active\s*$/,
    /** Заголовок окна (CSS переводит "Login not active" в верхний регистр). */
    notActiveModal: /LOGIN NOT ACTIVE/i,
    ok: /^\s*OK\s*$/i,
    /** Видимое поле поиска непрозрачно; до нажатия на лупу у него opacity 0. */
    visibleOpacity: '1',
  },
  /** Действия самостоятельного возврата статуса "Active", которых не должно быть на странице входа. */
  reactivation: /\b(re-?)?activat|restore (access|status|login)|set active/i,
  routes: {
    login: /\/account\/login/,
    firmware: /\/wp\/firmware\/history(\/|\?|$)/,
    search: /\/wp\/search\?query=/,
    /** Решение заказчика 07.12.2026: после входа администратора в том же браузере открывается выбор портала. */
    onboarding: /\/wp\/onboarding(\/|\?|$)/,
  },
  /** Ожидание окончания анимации появления поля поиска. */
  searchFieldWaitMs: 5_000,
  api: {
    /** Сохранение статуса: PUT /api/admin/user/{id}/disabled с телом {"value": true|false}. */
    statusSave: /\/api\/admin\/user\/[^/]+\/disabled$/,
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
    statusActive:
      '6.2 На странице отображается поле "Status" с дропдауном; текущий статус равен "Active".',
    statusNotActive: '8.1 Статус пользователя изменяется с "Active" на "Not active".',
    noSession: '13.1 Аутентифицированная сессия деактивированного пользователя не создаётся.',
    modal: '13.2 Отображается модальное окно "LOGIN NOT ACTIVE".',
    noReactivation:
      '14.1 На странице авторизации отсутствует действие самостоятельного возврата статуса "Active".',
    searchNotActive:
      '20.1 Открывается страница с заголовком из "Search result for “", фактического Email пользователя ' +
      'и закрывающей кавычки "”"; поле "Status" содержит "Not active".',
    statusRestored:
      '22.1 Статус пользователя изменяется с "Not active" на "Active" только после действия администратора.',
    session: '27.1 Создаётся аутентифицированная сессия пользователя.',
  },
};
