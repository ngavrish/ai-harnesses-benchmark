import { createRunName } from './runData.js';

const CASE_ID = 'AA-900427-001';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения без учёта регистра.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
}

/** Данные кейса AA-900427-001: выбор конфигурации отмечается галочкой и открывает "5. Add details". */
export const ECU_PROFILE_CONFIG_SELECT = {
  caseId: CASE_ID,
  title: 'Выбор конфигурации отмечается галочкой и открывает "5. Add details"',
  metadata: {
    tag: [`@${CASE_ID}`, '@coverage:direct'],
    annotation: [
      { type: 'allure.label.checklistCaseId', description: CASE_ID },
      { type: 'tms', description: CASE_ID },
    ],
  },
  buildExactText,
  /** Имя профиля в визарде с меткой прогона; профиль в кейсе не создаётся. */
  profileName: createRunName('AA-900427 profile'),
  /** Своя Custom ECM-конфигурация Cal ID кейса с меткой прогона (создаётся в Preconditions). */
  customConfigName: createRunName('AA-900427 ECM Custom'),
  stepTitles: {
    name: '2. Enter ecu profile name',
    upload: '3. Upload binary files',
    configuration: '4. Select configuration',
    details: '5. Add details',
  },
  /** Заголовок списка ECM: DOM-текст "Configurations" рядом с бейджем ECM, заглавные рисует CSS. */
  ecmListBadge: 'ECM',
  noConfiguration: 'No configuration',
  configTypes: {
    default: 'Default',
    extended: 'Extended',
    custom: 'Custom',
  },
  /** Видимая галочка выбранного пункта: иконка check-icon с непрозрачностью 1. */
  checkedOpacity: '1',
  checkedClass: /(^|\s)check(\s|$)/,
  /** Сколько ждать проявления галочки (CSS opacity) после выбора пункта. */
  checkIconTimeoutMs: 10000,
  /** Тайм-аут кейса: создание конфигурации и скачивание файла на стенде бывают дольше минуты. */
  testTimeoutMs: 600000,
  /** Пункты Expected results кейса; номер пункта входит в название шага проверки. */
  expected: {
    listTypes:
      '1.1 В списке доступны "No configuration", Default-, Extended- и Custom-конфигурации.',
    checkIcon: '1.2 Рядом с именем выбранной Custom-конфигурации отображается иконка галочки.',
    detailsStep: '2.1 Открывается шаг "5. Add details".',
  },
};
