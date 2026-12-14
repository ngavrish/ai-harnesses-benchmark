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

const CASE_ID = 'AA-901021-001';

/**
 * Данные кейса AA-901021-001: раздел "SUBSCRIPTIONS" экрана "Login Information" показывает статусы
 * подписок, переключатель Drivewyze, отмену активной подписки и оформление неактивной.
 */
export const LOGIN_INFO_SUBSCRIPTIONS = {
  caseId: CASE_ID,
  title:
    'Раздел "SUBSCRIPTIONS" показывает статусы подписок, переключатель Drivewyze, отмену и оформление подписки @serial',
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
  /** Медленный стенд и, при необходимости, оформление Drivewyze со Stripe. */
  testTimeoutMs: 420000,
  loginTimeoutMs: 60000,
  paymentTimeoutMs: 120000,
  routes: {
    onboarding: '/wp/onboarding',
    fleetPortalPrefix: '/eld/',
    loginInfo: '/wp/loginInfo',
    drivewyzeOverview: '/eld/wp/drivewyze/overview',
    drivewyzeVehicles: '/eld/wp/drivewyze/vehicles',
    eldSubscription: '/eld/wp/subscription/overview',
  },
  texts: {
    loginInfoMenuItem: 'Login info',
    sectionTitle: 'SUBSCRIPTIONS',
    eldName: 'EZ LYNK ELD',
    drivewyzeName: 'Drivewyze',
    notActive: 'Not active',
    pendingCancellation: 'Pending cancellation',
    subscribe: 'Subscribe',
    nextPayment: /^\s*Next payment \d{2}\/\d{2}\/\d{2}\s*$/u,
    freeServicesSwitch: 'Enable Drivewyze Free services for all vehicles',
    tooltipIcon: '?',
    tooltipText: /safety notifications from Drivewyze/u,
    cancelSubscription: 'Cancel subscription',
    portalSwitcherTitle: 'You can switch between applications here.',
    technicianPortal: 'Technician',
    subscriptionScreenTitle: 'Subscription',
    proceedToSubscription: 'Proceed to subscription',
    addNewVehicle: 'Add new vehicle',
    jurisdictionPlaceholder: 'Select license jurisdiction (required)',
    jurisdiction: 'Alabama (AL)',
    holderPlaceholder: 'e.g. JOHN DOE',
    manageSubscription: 'Manage subscription',
    usBypassAll: 'US Bypass (US)',
    usProgram: 'US',
    congratulations: 'Congratulations!',
    changedSuccessfully: 'Your subscription has been changed successfully',
  },
  /** Своё ТС для оформления Drivewyze (только если подписка не активна): ID ≤ 10 символов без пробелов. */
  vehicle: {
    namePrefix: 'AA901021',
    idPrefix: 'A',
    platePrefix: 'AA',
    /** VIN без контрольной цифры (позиция 9) и без 6 последних цифр. */
    vinPrefix: '1FTFW1ET',
    vinMiddle: 'DF',
  },
  /** Тестовая карта стенда из уточнения F.29: любой CVC, любой держатель, дата из будущего. */
  card: { number: '4242424242424242', expiry: '12/30', cvc: '123', holder: 'TEST HOLDER' },
  /** Промежуточные пункты Expected results; 3.1 — финальная проверка из uiExpectedResults.json. */
  expected: {
    statuses: '1.1 Отображается информация о статусе подписок.',
    eld: '1.2 Показана подписка "EZ LYNK ELD".',
    drivewyze: '1.3 Показана подписка "Drivewyze".',
    freeServicesSwitch:
      '1.4 Показан переключатель "Enable Drivewyze Free services for all vehicles" со значком "?" (подсказка о безопасных уведомлениях Drivewyze).',
    cancel: '2.1 Для активной подписки есть возможность отмены.',
  },
};
