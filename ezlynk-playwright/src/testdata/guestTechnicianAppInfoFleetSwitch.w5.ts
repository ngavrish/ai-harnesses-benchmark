import { GUEST_TECHNICIAN_FLEET_SWITCH } from './guestTechnicianFleetSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900065-006';

/**
 * Строит Email кейса: {{MAIL_LOCAL}}+aa900065-006-r<повтор>[-N]-<метка прогона> на домене ящика IMAP.
 * Гостевые аккаунты не удаляются, поэтому каждому прогону нужен новый логин; метка отличается от
 * AA-900065-001…005, чтобы прогоны соседних кейсов не пересекались.
 * @param repeat — Номер повтора теста.
 * @param attempt — Номер адреса, начиная с 1.
 * @returns Адрес кейса.
 */
function buildEmail(repeat: number, attempt: number): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  return createRunEmail(`aa900065-006-r${repeat}${suffix}`);
}

/**
 * Данные кейса AA-900065-006: со страницы, которую открывает пункт "Technician App Information" портала
 * техника, 9dot переключает на портал флит-менеджера.
 */
export const GUEST_TECHNICIAN_APP_INFO_FLEET_SWITCH = {
  ...GUEST_TECHNICIAN_FLEET_SWITCH,
  caseId: CASE_ID,
  title:
    'Со страницы Technician App Information портала техника доступно переключение на портал флит-менеджера',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Логин регистрируется на адресе MAIL_IMAP_USER с меткой +aa900065-006-r<повтор>[-N]-<метка прогона> ' +
          'вместо {{MAIL_LOCAL}}+aa900065@{{MAIL_DOMAIN}}: письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, ' +
          'а гостевые аккаунты не удаляются. Стартовая страница открывается пунктом "Technician App Information" ' +
          'группы "Settings"; у гостевого техника стенд открывает по нему форму "Fill in to complete the ' +
          'registration" (/wp/technician/create) — решение заказчика 07.12.2026: верно поведение стенда.',
      },
    ],
  },
  buildEmail,
  /** Адрес страницы, которую у гостевого техника открывает пункт "Technician App Information". */
  appInformationUrl: /\/wp\/technician\/create(\?|$)/,
  /** Тексты группы "Settings" боковой навигации портала техника. */
  settingsTexts: {
    /** Кнопка группы "Settings". */
    settings: /^\s*Settings\b/,
    /** Пункт группы "Settings". */
    appInformation: 'Technician App Information',
  },
};
