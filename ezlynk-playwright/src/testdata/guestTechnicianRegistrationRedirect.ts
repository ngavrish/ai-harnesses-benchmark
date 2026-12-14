import { NEW_USER_PORTAL_CHOOSER } from './newUserPortalChooser.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900058-001';

/** Текст ожидаемого результата кейса: одинаковый для всех десяти пунктов. */
const REGISTRATION_OPENS = 'Открывается страница "Fill in to complete the registration".';

/**
 * Строит Email гостевого техника кейса: {{MAIL_LOCAL}}+aa900058-r<повтор>[-N]-<метка прогона>
 * на домене ящика IMAP. Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а гостевой аккаунт
 * по кейсу не удаляется, поэтому каждому прогону нужен свой новый логин (подготовка, context/README).
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес гостевого техника.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900058-r${repeat}${suffix}`);
}

/** Данные кейса AA-900058-001: действия гостевого техника открывают регистрационную форму. */
export const GUEST_TECHNICIAN_REGISTRATION_REDIRECT = {
  caseId: CASE_ID,
  title: 'Действия гостевого техника открывают страницу "Fill in to complete the registration"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Гостевой аккаунт не удаляется, а письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому ' +
          'вместо +aa900058 логин кейса — адрес MAIL_IMAP_USER с меткой +aa900058-r<повтор>[-N]-<метка прогона>, ' +
          'зарегистрированный и подтверждённый в отдельном контексте браузера.',
      },
    ],
  },
  buildEmail,
  readEnv: NEW_USER_PORTAL_CHOOSER.readEnv,
  /** Таймаут теста: регистрация, письмо по IMAP, гостевой техник и 28 шагов кейса. */
  testTimeoutMs: 600_000,
  /** Ожидание загрузки страниц портала. */
  pageLoadTimeoutMs: 60_000,
  /** Задержка app-button: клик раньше 300 мс после появления кнопки теряется. */
  buttonClickDelayMs: 300,
  /** Прокрутка таблицы Cal ID: шаг колеса, ожидание подгрузки строк и общий лимит. */
  scroll: { stepPx: 2_000, waitMs: 5_000, loadTimeoutMs: 120_000 },
  /** Cal ID из Preconditions: общая папка стенда, тест её только наводит и открывает меню. */
  calId: 'F_SUPERDUTY_1112_67LCA',
  routes: {
    customers: '/wp/customers',
    ecuProfiles: '/wp/ecuProfile/list/public',
    configurations: '/wp/ecuMapConfigs',
    autoLynk: '/wp/autosharing/queue',
    sharing: '/wp/sharing/byme',
    employees: '/wp/companyEmployee',
    registration: '/wp/technician/create',
    login: '/account/login',
  },
  /** Адрес страницы "Fill in to complete the registration". */
  registrationUrl: /\/wp\/technician\/create(?:[?#]|$)/,
  roles: { guest: 'technicianGuest' },
  texts: {
    registrationHeader: 'Fill in to complete the registration',
    refillBalance: 'Refill balance',
    newProfile: 'New',
    viewDemo: 'View demo',
    settings: /^\s*Settings\b/,
    employees: 'Manage Employees',
    technicianAppInformation: 'Technician App Information',
    gotIt: 'Got it!',
    cancel: 'Cancel',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    refillBalance: `2.1 ${REGISTRATION_OPENS}`,
    openEcuEditor: `5.1 ${REGISTRATION_OPENS}`,
    newProfile: `7.1 ${REGISTRATION_OPENS}`,
    addEcuProfile: `10.1 ${REGISTRATION_OPENS}`,
    viewDemo: `14.1 ${REGISTRATION_OPENS}`,
    addConfiguration: `17.1 ${REGISTRATION_OPENS}`,
    addLynk: `20.1 ${REGISTRATION_OPENS}`,
    newShare: `23.1 ${REGISTRATION_OPENS}`,
    inviteEmployee: `26.1 ${REGISTRATION_OPENS}`,
    technicianAppInformation: `28.1 ${REGISTRATION_OPENS}`,
  },
};
