import { readRunTag } from './runData.w5.js';
const CASE_ID = 'AA-900062-001';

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
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900062[-N]-<метка прогона>@{{MAIL_DOMAIN}}.
 * Письма стенда на MAIL_DOMAIN не доходят до ящика IMAP, поэтому локальная часть и домен
 * берутся из MAIL_IMAP_USER — адреса с «+меткой» на нём приходят в тот же ящик (подготовка, context/README).
 * Суффикс -N (с 2) — для повторных прогонов по Cleanup кейса, метка прогона — по context/README.
 * @param attempt — Номер прогона, начиная с 1.
 * @returns Адрес гостевого техника.
 */
function buildEmail(attempt: number): string {
  const [local, domain] = readEnv('MAIL_IMAP_USER').split('@');
  const suffix = attempt > 1 ? `-${attempt}` : '';
  const variant = readRunTag();
  return `${local}+aa900062${suffix}-${variant}@${domain}`;
}

/** Данные кейса AA-900062-001: регистрационная форма гостевого техника и её отправка. */
export const GUEST_TECHNICIAN_REGISTRATION = {
  caseId: CASE_ID,
  title: 'Отправка регистрационной формы заменяет гостевого техника подтверждённым аккаунтом',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется ' +
          'и подтверждается на адресе MAIL_IMAP_USER с меткой +aa900062[-N]-<метка прогона>.',
      },
    ],
  },
  buildEmail,
  readEnv,
  /** Сколько адресов перебирать в поисках пригодного. */
  maxEmailAttempts: 40,
  /** Таймаут теста: регистрация, ожидание письма, гостевой техник и отправка формы. */
  testTimeoutMs: 420_000,
  navigationTimeoutMs: 60_000,
  /** Задержка app-button: повторный клик по кнопке раньше 300 мс теряется. */
  buttonClickDelayMs: 300,
  routes: {
    signUp: '/account/signUp',
    login: '/account/login',
    portal: '/wp/',
    onboarding: '/wp/onboarding',
    technicianCreate: '/wp/technician/create',
  },
  loginRequest: { path: '/api/account/login', method: 'POST' },
  signUpRequest: { path: '/api/account/signUp', method: 'POST' },
  confirmRequest: { path: '/api/account/confirm', method: 'GET' },
  infoRequest: { path: '/api/web-application/operation/info', method: 'GET' },
  /** Сколько раз открывать портал заново, если его загрузку оборвала навигация самого приложения. */
  infoLoadAttempts: 3,
  submitRequest: { path: '/api/web-application/operation/confirm-technician', method: 'POST' },
  /** Коды ответа POST /api/account/login (тело error). */
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  /** Алиасы ролей аккаунтов пользователя в GET /operation/info. */
  roles: { technician: 'technician', guest: 'technicianGuest' },
  texts: {
    accessNow: 'Access now',
    checkEmail: 'Please check your email',
    privacy: 'Please read and accept Privacy Policy',
    submit: 'Submit',
  },
  mail: {
    subject: 'Confirm your EZ LYNK login',
    button: /confirm\s+login/i,
    waitMs: 150_000,
    pollIntervalMs: 10_000,
    /** Неподтверждённый адрес мог быть зарегистрирован раньше прогона: письмо ищется за сутки. */
    lookbackMs: 24 * 60 * 60 * 1000,
  },
  form: {
    name: 'AA-900062 tech',
    phone: '+12025550162',
    recoveryPhone: '+12025550262',
    /** Символ, который шаг 1 пытается ввести в поле "Email". */
    emailEditKey: 'x',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    emailReadonly: '1.1 Поле "Email" недоступно для редактирования.',
    emailValue: '1.1 Значение поля "Email" не изменяется.',
    fieldsEditable:
      '1.2 Поля "Name displayed", "Send replies to", "Contact phone" и "Recovery phone" доступны для редактирования.',
    technicianCreated: '6.1 Для пользователя создаётся подтверждённый аккаунт техника.',
  },
};
