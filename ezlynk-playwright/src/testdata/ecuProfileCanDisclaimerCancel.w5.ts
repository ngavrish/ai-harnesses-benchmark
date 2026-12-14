import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900374-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900374-001: кнопка "Cancel" закрывает "Disclaimer" без перехода к CAN-командам. */
export const ECU_PROFILE_CAN_DISCLAIMER_CANCEL = {
  caseId: CASE_ID,
  title: 'Кнопка "Cancel" закрывает disclaimer без перехода к CAN-командам',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900374 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900374 CAN r${runLabel.repeat}`);
  },
  /** Сведения о сессии: поле company.canCommandDisclaimerAccepted отражает [dbo].[Company]. */
  sessionInfoPath: '/api/web-application/operation/info',
  /** CanCommandDisclaimerAccepted = 0 в ответе сессии приходит как false. */
  flagNotAccepted: false,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    closed: '1.1 Модальное окно "Disclaimer" закрывается.',
    staysOnInfo: '1.2 Техник остаётся на вкладке "INFO" страницы выбранного ECU-профиля.',
    flagUnchanged: '1.3 В [dbo].[Company] значение CanCommandDisclaimerAccepted остаётся равным 0.',
  },
};
