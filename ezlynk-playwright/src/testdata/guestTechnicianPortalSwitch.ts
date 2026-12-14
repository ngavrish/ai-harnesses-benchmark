import { FLEET_TO_TECHNICIAN_SWITCH as technicianData } from './fleetToTechnicianSwitch.js';
import { PORTAL_SWITCH, type PortalSwitchParty } from './portalSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900035-004';

/**
 * Данные кейса AA-900035-004: из "Logs" портала флит-менеджера 9dot создаёт гостевой аккаунт техника,
 * контрол своей компании открывает "Technician App Information", боковое меню — роль эмплои.
 */
export const GUEST_TECHNICIAN_PORTAL_SWITCH = {
  ...PORTAL_SWITCH,
  caseId: CASE_ID,
  title:
    'Меню 9dot создаёт гостевой аккаунт техника из портала флит-менеджера, боковое меню — роль эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому пользователь и техник-работодатель ' +
          'кейса берутся на адресе MAIL_IMAP_USER с метками +aa900035-techguest[-N]-<метка прогона> и ' +
          '+aa900035-owner[-N]-<метка прогона>; гостевой техник не удаляется, адрес каждый прогон новый.',
      },
    ],
  },
  /** Пользователь кейса: флит-менеджер ("Access now" в FLEET MANAGER) без аккаунта техника. */
  guestUser: {
    /**
     * Строит адрес пользователя кейса с меткой прогона.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес пользователя.
     */
    buildEmail: (attempt: number): string =>
      createRunEmail(attempt > 1 ? `aa900035-techguest-${attempt}` : 'aa900035-techguest'),
    technicianForm: { name: 'AA-900035 techguest', phone: '+12025550137' },
    fleetForm: {
      firstName: 'AA-900035',
      lastName: 'techguest',
      carrierName: 'AA-900035 techguest',
    },
  } satisfies PortalSwitchParty,
  /** Сколько запасных адресов пользователя перебирать в одном прогоне. */
  maxGuestEmailAttempts: 3,
  texts: {
    ...PORTAL_SWITCH.texts,
    technicianAppInformation: technicianData.texts.technicianAppInformation,
    /** Кнопка блока портала онбординг-страницы. */
    accessNow: /^\s*Access now\s*$/i,
  },
  loginCodes: { ok: 'OK', unknownEmail: '401.0.10', unconfirmed: '401.0.6' },
  /** Алиас роли гостевого аккаунта техника. */
  technicianGuestRole: 'technicianGuest',
  /** Алиас роли гостевого аккаунта флит-менеджера (создаётся "Access now" в FLEET MANAGER). */
  fleetManagerGuestRole: 'eldFleetManagerGuest',
  technicianPortalUrl: technicianData.technicianPortalUrl,
  customersUrl: technicianData.customersUrl,
  technicianAppInformationUrl: technicianData.technicianAppInformationUrl,
  employeeTechnicianPortalTitle: technicianData.employeeTechnicianPortalTitle,
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    ...technicianData.expected,
    guestTechnicianAccount:
      '2.2 Автоматически создаётся гостевой аккаунт техника, пользователь авторизован в нём.',
  },
};
