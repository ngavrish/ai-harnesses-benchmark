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

const CASE_ID = 'AA-901116-001';

/** Данные кейса AA-901116-001: файл Supported Vehicles со скидкой для старого Cal ID. */
export const SUPPORTED_VEHICLES_DISCOUNT = {
  caseId: CASE_ID,
  title:
    'Загруженный администратором файл Supported Vehicles показывает скидку для старого Cal ID в списке техника',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct', '@serial'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Файлов PREP-FILE-12 (CSV) нет, стенд принимает XML, а хранимый файл устарел (400 "Incorrect Cal ID"). ' +
          'Исходный файл собирается из текущего XML со списками Cal ID из /api/lynkCapability, ' +
          'файл со скидкой — тот же, где Cal ID перенесён в oldCalIds со скидкой.',
      },
    ],
  },
  /** Учётные данные администратора и адрес стенда читаются только из окружения. */
  get adminCredentials() {
    return {
      baseUrl: readRequiredEnv('WEB_BASE_URL'),
      email: readRequiredEnv('ADMIN_EMAIL'),
      password: readRequiredEnv('ADMIN_PASSWORD'),
    };
  },
  calId: 'F_SUPERDUTY_1112_67LCA',
  files: {
    discount: 'AAT-PREP supported vehicles discount.xml',
    original: 'AAT-PREP supported vehicles original.xml',
    mimeType: 'text/xml',
  },
  /** Скидка для старых Cal ID в токенах: 4-WEEK и PERMANENT. */
  oldCalIdsDiscount: { fourWeeks: '3', permanent: '6' },
  selectFileText: 'select a file',
  submitText: 'Submit',
  routes: {
    supportedVehicles: '/wp/administration/SupportedVehicles',
    customers: '/wp/customers',
  },
  api: {
    file: '/api/admin/vehicle/supportedVehicles/file',
    config: '/api/admin/vehicle/supportedVehicles',
    capabilities: '/api/lynkCapability',
    customerList: '/api/Customer/list',
  },
  loginTimeoutMs: 60000,
  uploadTimeoutMs: 60000,
  testTimeoutMs: 300000,
  /** Состояние строки Cal ID, которое требует пункт 4.1. */
  expectedPrice: { hasDiscount: true, oldPriceStruck: true, oldPriceLeftOfNew: true },
};
