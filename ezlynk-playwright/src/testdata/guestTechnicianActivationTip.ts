import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900088-001';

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

/** Способ закрытия тултипа: отдельный запуск кейса. */
export type ActivationTipCloseMode = 'cross' | 'enterInformation';

/**
 * Строит Email гостевого техника кейса: plus-адрес ящика IMAP с меткой aa900088-<способ>-r<повтор>[-N]
 * и меткой прогона. Каждый запуск и повтор берут свой логин: закрытие тултипа может запоминаться у логина.
 * @param mode — Способ закрытия тултипа.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес гостевого техника.
 */
function buildEmail(mode: ActivationTipCloseMode, repeat: number, attempt: number): string {
  const modeTag = mode === 'cross' ? 'x' : 'e';
  return createRunEmail(`aa900088-${modeTag}-r${repeat}${attempt > 1 ? `-${attempt}` : ''}`);
}

const metadata = {
  tag: [`@${CASE_ID}`, '@coverage:direct'],
  annotation: [
    { type: 'allure.label.checklistCaseId', description: CASE_ID },
    { type: 'tms', description: CASE_ID },
    {
      type: 'prep-substitution',
      description:
        'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому логин кейса регистрируется и подтверждается ' +
        'на адресе MAIL_IMAP_USER с меткой +aa900088-<способ>-r<повтор>[-N]-<метка прогона>.',
    },
    {
      type: 'prep-difference',
      description:
        'На стенде у нового логина после "Access now" сначала показывается подсказка 9dot ' +
        '"You can switch between applications here."; тултип активации — после её закрытия. Подсказка 9dot ' +
        'закрывается "Got it!" в Preconditions (другой профиль браузера).',
    },
  ],
};

/** Данные кейса AA-900088-001: подсказка активации гостевого техника и её закрытие. */
export const GUEST_TECHNICIAN_ACTIVATION_TIP = {
  caseId: CASE_ID,
  runs: {
    cross: {
      mode: 'cross' as ActivationTipCloseMode,
      title: 'Подсказка активации гостевого техника закрывается крестиком',
      metadata,
    },
    enterInformation: {
      mode: 'enterInformation' as ActivationTipCloseMode,
      title: 'Подсказка активации гостевого техника открывает регистрационную форму',
      metadata,
    },
  },
  buildEmail,
  readEnv,
  /** Сколько адресов перебирать в поисках пригодного. */
  maxEmailAttempts: 5,
  /** Таймаут теста: регистрация, письмо подтверждения, гостевой техник и сценарий. */
  testTimeoutMs: 420_000,
  /** Ожидание загрузки страниц портала и страницы входа. */
  pageLoadTimeoutMs: 60_000,
  /** Сколько раз открывать страницу, если стенд прервал навигацию своим переходом. */
  navigationAttempts: 3,
  routes: {
    login: '/account/login',
    onboarding: '/wp/onboarding',
    portal: '/wp/',
    technicianCreate: '/wp/technician/create',
  },
  onboardingUrl: /\/wp\/onboarding(?:[/?#]|$)/,
  customersUrl: /\/wp\/customers(?:[/?#]|$)/,
  technicianCreateUrl: /\/wp\/technician\/create(?:[/?#]|$)/,
  roles: { technician: 'technician', guest: 'technicianGuest' },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  hideSwitchTipRequest: {
    path: '/api/web-application/operation/switch-mode-tip/hide',
    method: 'POST',
  },
  /** Задержка app-button: клик раньше 300 мс после отрисовки кнопки теряется. */
  buttonClickDelayMs: 300,
  /** Класс стрелки тултипа активации: стрелка слева сверху, к кнопке бокового меню. */
  tipArrowClass: /\btriangle-left_top\b/,
  /** Допустимый зазор (px) между правым краем кнопки бокового меню и тултипом. */
  tipGapPx: 40,
  texts: {
    gotIt: 'Got it!',
    cancel: 'Cancel',
    tip: 'Your technician account is not active yet. Enter your technician app information to activate the account.',
    enterInformation: 'Enter information',
    myTechnicianAccount: 'My Technician Account',
    registrationHeader: 'Fill in to complete the registration',
    selectPortalTitle: 'Select Portal - EZ LYNK',
    technician: 'TECHNICIAN',
    logOut: 'Log out',
  },
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    portalChooser: '3.1 Открывается страница выбора портала.',
    guestPortal: '4.1 Открывается портал гостевого техника.',
    tipShown:
      '4.2 Отображается тултип "Your technician account is not active yet. Enter your technician app information to activate the account.".',
    tipPointsToAccount:
      '4.3 Тултип указывает на кнопку "My Technician Account" с плейсхолдером аватарки в левом боковом меню.',
    tipClosedByCross: '5.1 В запуске со способом "крестик" тултип закрывается.',
    tipClosedByEnterInformation:
      '6.1 В запуске со способом "Enter information" тултип закрывается и открывается страница "Fill in to complete the registration".',
  },
};
