import { PORTAL_SWITCH, type PortalSwitchParty } from './portalSwitch.js';
import { createRunEmail } from './runData.js';

const CASE_ID = 'AA-900035-002';

/** Данные кейса AA-900035-002: 9dot создаёт гостевой аккаунт флит-менеджера, боковое меню — роль эмплои. */
export const GUEST_FLEET_PORTAL_SWITCH = {
  ...PORTAL_SWITCH,
  caseId: CASE_ID,
  title:
    'Меню 9dot создаёт гостевой аккаунт флит-менеджера из портала техника, боковое меню — роль эмплои',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
      {
        type: 'prep-substitution',
        description:
          'Письма стенда на MAIL_DOMAIN не приходят в ящик IMAP, поэтому пользователь и техник-работодатель ' +
          'кейса берутся на адресе MAIL_IMAP_USER с метками +aa900035-fmguest[-N]-<метка прогона> и ' +
          '+aa900035-owner[-N]-<метка прогона>; гостевой флит-менеджер не удаляется, адрес каждый прогон новый.',
      },
    ],
  },
  /** Пользователь кейса: техник "AA-900035 tech" без своего аккаунта флит-менеджера. */
  guestUser: {
    /**
     * Строит адрес пользователя кейса с меткой прогона.
     * @param attempt — Номер адреса, начиная с 1.
     * @returns Адрес пользователя.
     */
    buildEmail: (attempt: number): string =>
      createRunEmail(attempt > 1 ? `aa900035-fmguest-${attempt}` : 'aa900035-fmguest'),
    technicianForm: { name: 'AA-900035 tech', phone: '+12025550135' },
    fleetForm: { firstName: 'AA-900035', lastName: 'tech', carrierName: 'AA-900035 tech' },
  } satisfies PortalSwitchParty,
  /** Алиас роли гостевого аккаунта флит-менеджера. */
  fleetManagerGuestRole: 'eldFleetManagerGuest',
  /** Пункты Expected results; номер пункта входит в название шага проверки. */
  expected: {
    ...PORTAL_SWITCH.expected,
    guestFleetAccount:
      '2.2 Автоматически создаётся гостевой аккаунт флит-менеджера, пользователь авторизован в нём.',
  },
};
