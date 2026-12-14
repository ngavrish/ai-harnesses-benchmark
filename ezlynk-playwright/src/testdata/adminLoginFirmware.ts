/**
 * Читает обязательную переменную окружения с данными стенда.
 * @param name — Имя переменной из .env стенда.
 * @returns Непустое значение переменной.
 */
function readRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CASE_ID = 'AA-900018-001';

/** Данные кейса AA-900018-001: вход администратора в новом браузере открывает "Firmware Versions". */
export const ADMIN_LOGIN_FIRMWARE = {
  caseId: CASE_ID,
  title:
    'Авторизация администратора в новом браузере открывает "Firmware Versions" без иконки 9dot',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Адрес стенда и учётная запись администратора ({{ADMIN_EMAIL}}, {{ADMIN_PASSWORD}}) — из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  routes: {
    login: '/account/login',
    portal: '/wp/',
    /** Страница "Firmware Versions" портала администратора. */
    firmware: /\/wp\/firmware\/history(\/|\?|$)/,
  },
  texts: {
    firmwareVersions: /^\s*Firmware Versions\s*$/,
    logOut: 'Log out',
  },
  /**
   * Пункты, означающие самостоятельное создание аккаунта техника, эмплои техника, флит-менеджера,
   * эмплои флит-менеджера, кастомера или драйвера.
   */
  accountCreationItems:
    /technician|fleet|customer|driver|employee|create|sign\s*up|regist|access now|portal/i,
  pageTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    loginForm:
      '1.1 На странице "LOG IN TO EZ LYNK" отображаются поля "Email" и "Password" и кнопка "Log in".',
    firmware: '3.1 Сразу открывается портал администратора и страница "Firmware Versions".',
    noNineDot: '4.1 Иконка 9dot в верхней правой части страницы отсутствует.',
    noAccountCreation:
      '4.2 Пользователь не может самостоятельно создать аккаунт техника, эмплои техника, ' +
      'флит-менеджера, эмплои флит-менеджера, кастомера или драйвера.',
  },
};

/** Данные кейса входа в портал администратора ("Firmware Versions"): администратор или сотрудник поддержки. */
export type AdminLoginFirmwareData = typeof ADMIN_LOGIN_FIRMWARE;
