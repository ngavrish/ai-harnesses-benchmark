const CASE_ID = 'AA-900008-001';

/** Данные кейса AA-900008-001: "Confirm login" в исходном письме подтверждает аккаунт. */
export const CONFIRM_LOGIN_WELCOME = {
  caseId: CASE_ID,
  title:
    'Кнопка "Confirm login" подтверждает аккаунт и открывает страницу "WELCOME TO EZ LYNK!" (исходное письмо)',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса: +aa900008-<метка прогона>, при занятом адресе +aa900008-2-… и далее. */
  emailTag: 'aa900008',
  /** В Preconditions ждём одно исходное письмо подтверждения. */
  originalMails: 1,
  welcomeHeader: 'WELCOME TO EZ LYNK!',
  confirmWaitMs: 60000,
  confirmPollIntervalMs: 3000,
  testTimeoutMs: 420000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmButton: '1.1 В письме отображается кнопка "Confirm login".',
    unconfirmed: '1.2 До нажатия "Confirm login" аккаунт имеет статус неподтверждённого.',
    confirmed: '2.1 Аккаунт становится подтверждённым.',
    welcome: '2.2 Открывается страница "WELCOME TO EZ LYNK!".',
  },
};
