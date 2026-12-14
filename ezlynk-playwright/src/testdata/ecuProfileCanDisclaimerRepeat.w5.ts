import { createRunName } from './runData.w5.js';
const CASE_ID = 'AA-900375-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/**
 * Данные кейса AA-900375-001: "Accept" без "Don't show this again" открывает CAN-команды, флаг компании
 * остаётся 0, и следующее открытие вкладки снова показывает "Disclaimer".
 */
export const ECU_PROFILE_CAN_DISCLAIMER_REPEAT = {
  caseId: CASE_ID,
  title: 'Принятие disclaimer без запоминания повторно показывает модальное окно',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900375 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900375 CAN r${runLabel.repeat}`);
  },
  /** CAN-команда кейса "AA-900375 cmd" с пустым описанием (имя с меткой прогона). */
  get command(): { name: string; description: string } {
    return { name: createRunName(`AA-900375 cmd r${runLabel.repeat}`), description: '' };
  },
  canTabText: /^\s*can commands \(1\)\s*$/i,
  disclaimerTitle: /^\s*Disclaimer\s*$/,
  /** CanCommandDisclaimerAccepted = 0 в ответе сессии приходит как false. */
  flagNotAccepted: false,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    tabOpened:
      '1.1 Модальное окно "Disclaimer" закрывается, и открывается вкладка "CAN COMMANDS (1)".',
    flagUnchanged: '1.2 В [dbo].[Company] значение CanCommandDisclaimerAccepted остаётся равным 0.',
    reopened:
      '3.1 Повторно открывается модальное окно "Disclaimer" с выключенным чекбоксом "Don\'t show this again".',
  },
};
