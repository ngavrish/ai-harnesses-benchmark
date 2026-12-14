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

const CASE_ID = 'AA-901024-001';

/** Данные кейса AA-901024-001: в веб-аккаунте "Employee at autotester" тот же профиль техника B. */
export const EMPLOYEE_ACCOUNT_PROFILE = {
  caseId: CASE_ID,
  /** Текущий аккаунт техника B — общее состояние учётки, поэтому @serial; Cleanup возвращает свой. */
  title: 'В веб-аккаунте другого пользователя отображается тот же профиль, что и у техника @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника B и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_B_EMAIL'),
      password: readRequiredEnv('TECH_B_PASSWORD'),
      account: 'TECH_B_EMAIL',
    };
  },
  testTimeoutMs: 300000,
  switchTimeoutMs: 120000,
  texts: {
    loginInformation: 'Login Information',
    rolesSharedWithMe: 'Roles Shared with Me',
    employeeRole: 'Employee at autotester',
    switchAppsHint: 'Got it!',
  },
  /** Алиасы роли текущего аккаунта (operation/info user.roleRealm.alias). */
  roles: { own: 'technician', employee: 'technicianEmployee' },
  infoRequestPath: '/api/web-application/operation/info',
  /** Пункт 2.1 — финальная проверка сценария. */
  expected: '2.1 Отображаются те же данные профиля, что и в аккаунте техника.',
};
