import { AUTORESPONDER_TECH_SYNC, type SessionAccount } from './autoresponderTechSync.js';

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

const CASE_ID = 'AA-900985-001';

/**
 * Данные кейса AA-900985-001: автоответчик, сохранённый эмплои, виден у техника и всех его эмплои.
 * Окно, вход и API те же, что в AA-900984-001.
 */
export const AUTORESPONDER_EMPLOYEE_SYNC = {
  caseId: CASE_ID,
  /** Автоответчик техника A — общая настройка стенда, поэтому кейс идёт последовательно (@serial). */
  title: 'Изменения автоответчика, сохранённые эмплои, видны у техника и всех его эмплои @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /**
   * Второй эмплои техника A. Эмплои "+aa900985-emp"/"+aa900985-emp2" на стенде не созданы, а приглашение на каждый
   * прогон копило бы эмплои у общего техника A без уборки; берутся уже активные эмплои техника A из .env:
   * первый — WEB_LOGIN_EMP2 (сессия эмплои AA-900984-001), второй — WEB_LOGIN_EMP3.
   * @returns Учётная запись второго эмплои.
   */
  get secondEmployee(): SessionAccount {
    return {
      account: 'WEB_LOGIN_EMP3',
      email: readRequiredEnv('WEB_LOGIN_EMP3'),
      password: readRequiredEnv('WEB_PASSWORD_EMP3'),
    };
  },
  message: 'AA-900985 auto reply',
  viewport: AUTORESPONDER_TECH_SYNC.viewport,
  /** Три входа, сброс и восемь открытий окна в трёх браузерах. */
  testTimeoutMs: 360_000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    modalOpened: '1.1 Открывается окно "AUTORESPONDER".',
    employeeSaved:
      '4.1 У эмплои +aa900985-emp отображаются сохранённый текст "AA-900985 auto reply" и включённое состояние.',
    technicianSaved: '5.1 У техника отображаются тот же текст и включённое состояние.',
    secondEmployeeSaved:
      '6.1 У эмплои +aa900985-emp2 отображаются тот же текст и включённое состояние.',
    employeeDisabled: '8.1 У эмплои +aa900985-emp переключатель выключен.',
    technicianDisabled: '9.1 У техника переключатель выключен.',
    secondEmployeeDisabled: '10.1 У эмплои +aa900985-emp2 переключатель выключен.',
  },
};
