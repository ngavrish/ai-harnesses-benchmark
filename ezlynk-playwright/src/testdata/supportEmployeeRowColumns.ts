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

const CASE_ID = 'AA-901199-001';

/** Данные кейса AA-901199-001: столбцы строки сотрудника поддержки в "Manage Support Personnel". */
export const SUPPORT_EMPLOYEE_ROW_COLUMNS = {
  caseId: CASE_ID,
  title: 'В строке сотрудника отображаются имя, телефон, Email, дата регистрации и статус @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  readEnv: readRequiredEnv,
  /** Учётные данные администратора; значения читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  /** Учётные данные тестового сотрудника поддержки; значения читаются только из окружения. */
  get supportCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('SUPPORT_EMAIL'),
      password: readRequiredEnv('SUPPORT_PASSWORD'),
    };
  },
  menu: {
    usersSettings: 'Users Settings',
    manageSupportPersonnel: 'Manage Support Personnel',
    settings: 'Settings',
    userInformation: 'User Information',
  },
  routes: {
    supportPersonnel: '/wp/adminEmployee/list',
  },
  api: {
    /** Список сотрудников поддержки (skip/take, query). */
    list: '/api/admin/adminEmployee/list',
    /** Сохранение "User Information" текущего сотрудника поддержки. */
    me: '/api/admin/adminEmployee/me',
  },
  texts: {
    logIn: 'Log in',
    save: 'Save',
    activeStatus: 'Active',
  },
  /** Заголовки столбцов строки сотрудника (на стенде "Phone" называется "Contact phone"). */
  columns: {
    name: "Employee's Name",
    email: 'Email',
    status: 'Status',
    phone: 'Contact phone',
    registered: 'Registered',
  },
  /**
   * Номер, который подготовка задаёт сотруднику поддержки, если телефон не заполнен
   * (на стенде у SUPPORT_EMAIL телефона нет). Формат поля — национальный номер US.
   */
  preparedPhone: '2015550123',
  /** Формат даты столбца "Registered" (M/D/YY h:mm AM/PM). */
  registeredFormat: {
    locale: 'en-US',
    options: {
      month: 'numeric',
      day: 'numeric',
      year: '2-digit',
      hour: 'numeric',
      minute: '2-digit',
    } as Intl.DateTimeFormatOptions,
  },
  loginTimeoutMs: 60000,
  testTimeoutMs: 180000,
  /** Пункт Expected results кейса; номер пункта входит в названия шагов проверки. */
  expected: {
    name: '1.1 В строке отображается "Employee\'s Name" сотрудника.',
    phone: '1.1 В строке отображается "Phone" сотрудника.',
    email: '1.1 В строке отображается "Email" сотрудника.',
    registered: '1.1 В строке отображается "Registered" сотрудника.',
    status:
      '1.1 В строке отображаются значения "Employee\'s Name", "Phone", "Email", "Registered" и "Status" сотрудника.',
  },
};
