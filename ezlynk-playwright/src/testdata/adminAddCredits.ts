const CASE_ID = 'AA-901246-001';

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

/** Данные кейса AA-901246-001: окно "ADD CREDITS" кастомера и начисление 10 кредитов. */
export const ADMIN_ADD_CREDITS = {
  caseId: CASE_ID,
  title:
    'Окно добавления кредитов кастомеру устроено так же, как окно добавления токенов техника @serial',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Кастомера {{MAIL_LOCAL}}+aa901246-cust@{{MAIL_DOMAIN}} на стенде нет ("No users"), а кастомеры ' +
          'создаются только мобильным приложением (пользователи, созданные через веб, в "Users Credit Balance" ' +
          'не попадают). Вместо него используется общий кастомер стенда "AAT-CUST2 Customer": его баланс ' +
          'возвращается в Cleanup, тест помечен @serial.',
      },
    ],
  },
  readEnv,
  /** Имя общего кастомера стенда, которым заменён отсутствующий тестовый кастомер. */
  customerName: 'AAT-CUST2 Customer',
  /** Таймаут теста: вход, эталонное окно "ADD TOKENS", поиск кастомера, начисление и Cleanup. */
  testTimeoutMs: 240_000,
  /** Ожидание входа и загрузки страниц стенда. */
  pageLoadTimeoutMs: 60_000,
  /** Добавляемое количество кредитов и значение для возврата баланса. */
  credits: { add: 10, revert: -10 },
  routes: { usersCreditBalance: '/wp/administration/usersCreditBalance' },
  api: {
    /** GET /api/admin/InAppPurchase/FindCustomers — результаты поиска "Users Credit Balance". */
    findCustomers: /\/api\/admin\/InAppPurchase\/FindCustomers$/i,
    /** PUT /api/admin/InAppPurchase/<id>/credits сохраняет изменение баланса кастомера. */
    credits: /^\/api\/admin\/InAppPurchase\/[^/]+\/credits$/i,
  },
  /** Ожидаемое устройство окна "ADD CREDITS" по пункту 1.1. */
  expectedView: {
    title: 'ADD CREDITS',
    emailShown: true,
    pairs: ['Current balance', 'Credits to add', 'Total balance'],
    fieldPair: 'Credits to add',
    hint: 'To remove credits, enter negative values',
    buttons: ['Cancel', 'Submit'],
  },
  texts: {
    usersSettings: 'Users Settings',
    usersCreditBalance: 'Users Credit Balance',
    search: 'Search by name, email',
    addCredits: 'Add credits',
    currentBalance: 'Current balance',
    cancel: 'Cancel',
    submit: 'Submit',
  },
};
