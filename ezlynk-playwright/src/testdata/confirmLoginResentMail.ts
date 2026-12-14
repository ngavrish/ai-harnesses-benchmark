const CASE_ID = 'AA-900008-002';

/**
 * Данные кейса AA-900008-002: "Confirm login" в повторно отправленном письме подтверждает аккаунт
 * и открывает страницу "WELCOME TO EZ LYNK!".
 */
export const CONFIRM_LOGIN_RESENT_MAIL = {
  caseId: CASE_ID,
  title:
    'Кнопка "Confirm login" подтверждает аккаунт и открывает страницу "WELCOME TO EZ LYNK!" (повторно отправленное письмо)',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса: +aa900008-2-<метка прогона>, при занятом адресе — с номером повтора. */
  emailTag: 'aa900008-2',
  /** Исходное письмо регистрации и письмо после "Resend Link". */
  mailsAfterResend: 2,
  welcomeHeader: 'WELCOME TO EZ LYNK!',
  /** Подтверждение на стенде применяется не мгновенно: вход опрашивается до кода "ok". */
  confirmedLoginCode: 'ok',
  confirmWaitMs: 60000,
  confirmPollIntervalsMs: [2000, 5000],
  pageTimeoutMs: 60000,
  testTimeoutMs: 720000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    confirmButton: '1.1 В письме отображается кнопка "Confirm login".',
    unconfirmed: '1.2 До нажатия "Confirm login" аккаунт имеет статус неподтверждённого.',
    confirmed: '2.1 Аккаунт становится подтверждённым.',
    welcome: '2.2 Открывается страница "WELCOME TO EZ LYNK!".',
  },
};
