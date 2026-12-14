import { readRunTag } from './runData.js';
const CASE_ID = 'AA-900035-003';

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
 * Строит адрес кейса {{MAIL_LOCAL}}+aa900035[-owner][-N]-<метка прогона> на домене ящика IMAP.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, а адреса с «+меткой» на домене MAIL_IMAP_USER
 * приходят в тот же ящик. Суффикс -N (с 2) — запасные адреса, если прежний остался в непригодном состоянии.
 * @param role — Роль адреса: user (пользователь кейса) или owner (техник-работодатель).
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildAddress(role: 'user' | 'owner', attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const tag = role === 'owner' ? '-owner' : '';
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return `${local}+aa900035${tag}${suffix}-${readRunTag()}@${domain}`;
}

/** Данные участника кейса: адреса, форма техника и форма аккаунта флит-менеджера. */
export type PortalSwitchParty = {
  /** Построитель адреса по номеру попытки. */
  buildEmail: (attempt: number) => string;
  /** "Name displayed" и "Contact phone" формы "Fill in to complete the registration". */
  technicianForm: { name: string; phone: string };
  /** Имя, фамилия и название перевозчика формы "PLEASE FILL IN YOUR ACCOUNT INFO". */
  fleetForm: { firstName: string; lastName: string; carrierName: string };
};

/**
 * Данные кейса AA-900035-003: из "Logs" портала флит-менеджера 9dot открывает свой аккаунт техника,
 * контрол своей компании — "Technician App Information", боковое меню — роль эмплои "AA-900035 owner".
 */
export const FLEET_TO_TECHNICIAN_SWITCH = {
  caseId: CASE_ID,
  title:
    'Меню 9dot переключает портал флит-менеджера на свой аккаунт техника, боковое меню — на роль эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому пользователь и техник-работодатель ' +
          'кейса берутся на адресе MAIL_IMAP_USER с метками +aa900035[-N]-<метка прогона> и +aa900035-owner[-N]-<метка прогона>; ' +
          'аккаунт флит-менеджера пользователя активируется формой /eld/wp/fleet-manager/create.',
      },
    ],
  },
  readEnv,
  /** Пользователь кейса: техник "AA-900035 tech" со своим флит-менеджером и ролью эмплои. */
  user: {
    /**
     * Строит адрес пользователя кейса.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес пользователя.
     */
    buildEmail: (attempt: number): string => buildAddress('user', attempt),
    technicianForm: { name: 'AA-900035 tech', phone: '+12025550135' },
    fleetForm: { firstName: 'AA-900035', lastName: 'tech', carrierName: 'AA-900035 tech' },
  } satisfies PortalSwitchParty,
  /** Техник-работодатель "AA-900035 owner", пригласивший пользователя эмплои. */
  owner: {
    /**
     * Строит адрес техника-работодателя.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес работодателя.
     */
    buildEmail: (attempt: number): string => buildAddress('owner', attempt),
    technicianForm: { name: 'AA-900035 owner', phone: '+12025550136' },
    fleetForm: { firstName: 'AA-900035', lastName: 'owner', carrierName: 'AA-900035 owner' },
  } satisfies PortalSwitchParty,
  /** Имя и фамилия пользователя в окне "INVITE EMPLOYEE". */
  invitee: { firstName: 'AA-900035', lastName: 'tech' },
  /** Название компании-работодателя в роли эмплои. */
  ownerCompany: 'AA-900035 owner',
  /** Название своей компании пользователя (техника и перевозчика). */
  ownCompany: 'AA-900035 tech',
  /** Таймаут теста: регистрации, активация флит-менеджера, приглашение и письмо, сценарий. */
  testTimeoutMs: 900_000,
  /** Ожидание загрузки портала: переход между порталами и ролями на стенде занимает до минуты. */
  portalLoadTimeoutMs: 180_000,
  /** Задержка app-button после отрисовки: более ранний клик теряется. */
  buttonClickDelayMs: 300,
  routes: {
    login: '/account/login',
    fleetManagerCreate: '/eld/wp/fleet-manager/create',
  },
  loginCodes: { ok: 'OK' },
  infoRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  confirmFleetManagerRequest: {
    path: '/api/web-application/operation/confirm-eldfleetmanager',
    method: 'POST',
  },
  /** Алиасы ролей аккаунтов пользователя (operation/info roleRealm.alias). */
  roles: {
    technician: 'technician',
    technicianEmployee: 'technicianEmployee',
    fleetManager: 'eldFleetManager',
  },
  /**
   * Форма "PLEASE FILL IN YOUR ACCOUNT INFO": адрес, город, штат и ZIP вместе должны занимать
   * 24–54 символа (проверка стенда).
   */
  accountForm: {
    address: '100 Congress Avenue',
    timeZone: 'Central Time UTC -6/-5',
    city: 'Austin',
    /** Начало названия штата вводится посимвольно: список штатов фильтруется по вводу с клавиатуры. */
    stateQueryStart: 'Te',
    stateQueryLastKey: 'x',
    state: 'Texas (TX)',
    zipCode: '73301',
    /**
     * Строит номер USDOT перевозчика: семь цифр от текущего времени, чтобы не совпасть с чужими перевозчиками.
     * @returns Номер USDOT.
     */
    buildUsdotNumber: (): string => String(1_000_000 + (Date.now() % 9_000_000)),
    usaCycleRule: 'USA 70-hour/8-day cycle',
  },
  inviteMail: {
    /** Текст кнопки письма-приглашения ("YOU WERE INVITED TO JOIN ..."). */
    button: /complete\s+registration/i,
    /** Сообщение страницы приглашения после принятия ("You've successfully completed the registration."). */
    completed: /successfully completed the registration/i,
  },
  texts: {
    technician: /^\s*Technician\s*$/,
    fleetManager: /^\s*Fleet Manager\s*$/,
    submit: /^\s*Submit\s*$/,
    /** Кнопка страницы приглашения: "Submit" для существующего логина, "Proceed" для нового. */
    inviteSubmit: /^\s*(Submit|Proceed)\s*$/,
    closeModal: /^\s*Close\s*$/,
    logOut: 'Log out',
    gotIt: 'Got it!',
    /** Окно, которое стенд показывает флит-менеджеру без подписки через несколько секунд после загрузки. */
    subscriptionNotActive: /subscription not active/i,
    rolesSharedWithMe: /^\s*Roles Shared with Me\s*$/,
    technicianAppInformation: /^\s*Technician App Information\s*$/,
    /** Пункт "Roles Shared with Me": "Employee at <компания-работодатель>". */
    employeeAtOwner: /^\s*Employee at AA-900035 owner\s*$/,
  },
  /** Класс выделенного (текущего) пункта меню 9dot. */
  activePortalClass: /\bportal-active\b/,
  /** Цвет названия выделенного пункта меню 9dot (синий #01B3E3). */
  activePortalColor: 'rgb(1, 179, 227)',
  /** Класс активной ссылки боковой панели. */
  activeLinkClass: /\bactive\b/,
  /** Адрес любой страницы портала техника (/wp/..., не портал флит-менеджера /eld/wp/...). */
  technicianPortalUrl: /^https?:\/\/[^/]+\/wp\//,
  /** Адрес страницы "Logs" портала флит-менеджера (с параметрами сортировки). */
  logsUrl: /\/eld\/wp\/logs(\?|$)/,
  /** Адрес страницы своей компании портала флит-менеджера ("Fleet Manager App Information"). */
  fleetCompanyUrl: /\/eld\/wp\/company(\?|$)/,
  /** Адрес страницы "Customers" портала техника (с параметрами списка). */
  customersUrl: /\/wp\/customers(\?|$)/,
  /** Адрес страницы своей компании портала техника ("Technician App Information"). */
  technicianAppInformationUrl: /\/wp\/settings\/technician-app-information(\?|$)/,
  /** Заголовок портала своего техника: "technician | AA-900035 tech" без "(employee)". */
  ownTechnicianPortalTitle: /^\s*technician\s*\|\s*AA-900035 tech\s*$/i,
  /** Заголовок портала эмплои техника: "technician | AA-900035 owner (employee)". */
  employeeTechnicianPortalTitle: /^\s*technician\s*\|\s*AA-900035 owner\s*\(employee\)\s*$/i,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalOptions: '1.1 В меню отображаются опции "Technician" и "Fleet Manager".',
    currentPortalHighlighted: '1.2 Опция текущего портала выделена синим.',
    technicianPortalOpened: '2.1 Открывается портал техника.',
    ownTechnicianAccount: '2.2 Пользователь авторизован в портале техника со своим аккаунтом.',
    technicianHighlighted: '3.1 Опция "Technician" выделена синим.',
    ownCompanyOpened:
      '5.1 Открывается аккаунт своей компании и страница "Technician App Information".',
    employeeAccount: '7.1 Пользователь переходит в аккаунт эмплои компании "AA-900035 owner".',
    ownerCustomers: '7.2 Открывается страница "Customers" компании "AA-900035 owner".',
  },
};
