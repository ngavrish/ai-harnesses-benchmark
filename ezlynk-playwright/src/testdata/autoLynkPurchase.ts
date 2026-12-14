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

const CASE_ID = 'AA-900910-001';

/** Данные кейса AA-900910-001: окно "5. CONFIRMATION" визарда "Add lynk" и покупка по "Submit". */
export const AUTO_LYNK_PURCHASE = {
  caseId: CASE_ID,
  title:
    'Подтверждение покупки показывает итоговую цену и количество элементов; покупка выполняется по кнопке "Submit"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Учётные данные техника A и адрес стенда читаются только из окружения. */
  get credentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('TECH_A_EMAIL'),
      password: readRequiredEnv('TECH_A_PASSWORD'),
    };
  },
  /** Учётные данные администратора AA для пополнения баланса техника A. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  vin: '1FT7W2BT7BEA00910',
  /** Минимальный баланс токенов перед шагом 1. */
  requiredBalance: 100,
  plan: 'Receive Only',
  queueItemType: /^\s*VIN\s*$/,
  confirmationTitle: /^\s*5\.\s*Confirmation\s*$/i,
  summaryRows: {
    tokensPerLynk: 'Tokens for 1 lynk',
    numberOfVins: 'Number of VINs',
    total: 'Total',
  },
  /** Значение "Number of VINs" для одного VIN. */
  numberOfVinsValue: /^\s*×\s*1\s*$/,
  /** Числовое значение цены в токенах. */
  tokenAmount: /^\s*\d+\s*$/,
  removeOption: 'Remove from the queue',
  removeModalTitle: /^\s*Confirm removal\s*$/i,
  adminTechnicianSection: 'Technician',
  routes: {
    queue: '/wp/autosharing/queue',
    onboarding: '/wp/onboarding',
  },
  /** На сколько месяцев назад расширять период списка QUEUE (по умолчанию стенд берёт 7 дней). */
  queuePeriodMonthsBack: 6,
  api: {
    queueList: '/api/AutoSharing',
    purchase: '/api/AutoSharing/Vin',
    tokenBalance: /\/api\/admin\/Company\/[^/]+\/TokenBalance$/,
  },
  loginTimeoutMs: 60000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmationShown:
      '1.1 Отображается окно с итоговой ценой ("Tokens for 1 lynk", "Total") и количеством элементов ("Number of VINs").',
    purchaseDone: '2.1 Покупка выполняется после нажатия "Submit".',
  },
};
