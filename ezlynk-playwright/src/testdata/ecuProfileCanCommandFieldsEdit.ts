import { createRunName } from './runData.js';
const CASE_ID = 'AA-900399-001';

/** Номер повтора теста (stable гоняет кейс несколько раз в одном воркере); задаётся фикстурой. */
const runLabel = { repeat: 0 };

/** Данные кейса AA-900399-001: имя, repeat rate и описание CAN-команды меняются на её странице. */
export const ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT = {
  caseId: CASE_ID,
  title:
    'Основные поля CAN-команды сохраняют имя, repeat rate, изменение, удаление и добавление описания',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  runLabel,
  /** Имя собственной копии "AA-900399 CAN" с меткой прогона и номером повтора. */
  get profileName(): string {
    return createRunName(`AA-900399 CAN r${runLabel.repeat}`);
  },
  /** Команда из Preconditions; живёт только в копии этого прогона. */
  commandName: 'AA-900399 cmd',
  originalDescription: 'AA-900399 original description',
  /** Значения шагов кейса. */
  renamedName: 'AA-900399 cmd renamed',
  changedDescription: 'AA-900399 description',
  addedDescription: 'AA-900399 added description',
  /** Значения строки "Line 1" из Preconditions. */
  line: { arbIdColumn: 'Arb id', arbId: '7E0', byte1Column: 'byte 1', byte1: '01' },
  /** Интервал, оставленный выбранным при создании; новая плашка — следующая за ним в списке. */
  initialRepeatRate: 'None',
  step1Title: /^\s*1\. Add command\s*$/i,
  step2Title: /^\s*2\. Add command\s*$/i,
  step3Title: /^\s*3\. Select repeat rate\s*$/i,
  saveButton: 'Save',
  canTabText: /^\s*can commands \(1\)\s*$/i,
  repeatRateModalTitle: /^\s*change repeat rate\s*$/i,
  /** Любой из текстов описаний кейса — их не должно быть в поле после удаления. */
  anyCaseDescription: /AA-900399 (original |added )?description/,
  /** Класс отображения пустого поля: вместо текста абзац показывает подсказку "Public description of …". */
  placeholderClass: /(^|\s)placeholder(\s|$)/,
  activeTileClass: /(^|\s)_active-item(\s|$)/,
  api: {
    /**
     * Формирует путь API сохранения поля CAN-команды.
     * @param profileId Id копии профиля.
     * @param commandId Id команды.
     * @param field Имя поля (name, repeatRate, description).
     * @returns Путь запроса PUT.
     */
    buildCommandFieldPath(profileId: number, commandId: number, field: string): string {
      return `/api/ECUProfileCANCommands/${profileId}/${commandId}/${field}`;
    },
  },
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    nameEditable: '1.1 Поле "COMMAND NAME" становится редактируемым.',
    nameSaved: '3.1 В поле "COMMAND NAME" отображается новое имя.',
    rateModal:
      '4.1 Открывается модальное окно "CHANGE REPEAT RATE" с плашками значений времени между повторами.',
    rateCurrentTick: '4.2 В плашке текущего значения отображается иконка галочки.',
    rateSelectedTick: '5.1 Иконка галочки отображается в выбранной плашке.',
    rateSaved:
      '6.1 Модальное окно закрывается, а поле "REPEAT RATE" отображает выбранное значение.',
    descriptionEditable: '7.1 Поле "DESCRIPTION" становится редактируемым.',
    descriptionChanged:
      '9.1 В поле "DESCRIPTION" отображается новое изменённое описание "AA-900399 description"; текст "AA-900399 original description" не отображается.',
    descriptionRemoved: '12.1 Поле "DESCRIPTION" отображается без текста описания.',
    descriptionEditableAgain: '13.1 Поле "DESCRIPTION" становится редактируемым.',
    descriptionAdded:
      '15.1 В поле "DESCRIPTION" отображается добавленное описание "AA-900399 added description".',
  },
};
