import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900065-002';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900065-002-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевые аккаунты не удаляются, поэтому каждому прогону нужен новый логин; метка отличается от
 * AA-900065-001, чтобы прогоны соседних кейсов не пересекались.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900065-002-r${repeat}${suffix}`);
}

/** Данные кейса AA-900065-002: с "ECU Profiles" портала техника 9dot переключает на портал флит-менеджера. */
export const GUEST_TECHNICIAN_ECU_PROFILES_FLEET_SWITCH = {
  ...GUEST_TECHNICIAN_FLEET_SWITCH,
  caseId: CASE_ID,
  title: 'Со страницы ECU Profiles портала техника доступно переключение на портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900065-002-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900065@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, ' +
          'а гостевые аккаунты не удаляются; после 9dot "Technician" стенд открывает "Customers", поэтому ' +
          'стартовая страница "ECU Profiles" открывается ссылкой навигации портала техника.',
      },
    ],
  },
  buildEmail,
  /** Адрес ссылки "ECU Profiles" в навигации портала техника. */
  ecuProfilesRoute: '/wp/ecuProfile/list/public',
  /** Адрес страницы "ECU Profiles" портала техника (с параметрами сортировки). */
  ecuProfilesUrl: /\/wp\/ecuProfile\/list\/public(\?|$)/,
};
