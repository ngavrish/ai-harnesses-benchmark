const CASE_ID = 'AA-900004-001';

/** Данные кейса AA-900004-001: "Resend Link" отправляет повторное письмо подтверждения. */
export const RESEND_LINK_MAIL = {
  caseId: CASE_ID,
  title: 'Кнопка "Resend Link" отправляет повторное письмо "Confirm your EZ LYNK login"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  /** Метка адреса кейса: +aa900004, при повторах +aa900004-2, -3 и далее. */
  emailTag: 'aa900004',
  /** В Preconditions в ящике ровно одно исходное письмо; после "Resend Link" — на одно больше. */
  originalMails: 1,
  resentMails: 1,
  api: {
    resendLink: '/api/account/signUp/resendLink',
  },
  testTimeoutMs: 540000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    mailCount: '2.1 Количество писем "Confirm your EZ LYNK login" увеличивается на одно.',
    confirmButton: '2.2 В новом письме отображается кнопка "Confirm login".',
    unconfirmed: '2.3 Аккаунт остаётся неподтверждённым до нажатия "Confirm login".',
  },
};
