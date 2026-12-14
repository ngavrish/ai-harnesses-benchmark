import { test, type Locator } from '@playwright/test';
import { ECU_MAP_INFO_UNITS as data } from '../testdata/ecuMapInfoUnits.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalBlendingPage } from './ThreeDimensionalBlendingPage.w7.js';

type MapInfoUnitsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapInfoUnitsFixtures.w7.js').test>[2]
>[0];

/** Подпись предела в секции "Info". */
type InfoField = (typeof data.infoFields)[number];

/** Units, Min и Max мапы или параметра. */
type InfoLimits = Record<InfoField, string>;

/** Данные мапы, которые редактор получил от стенда при её выборе: пределы, единицы, параметры. */
type MapValueBody = {
  min?: number;
  max?: number;
  z?: { units?: string } | null;
  parameters?: Array<{
    name: string;
    min?: number;
    max?: number;
    n?: { data: number; units?: string } | null;
  }> | null;
};

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Экранированный текст.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/**
 * Формирует ожидаемый текст подписи секции "Info" вида "Units: mm3" (пробелы вокруг значения любые).
 * @param field Подпись предела.
 * @param value Ожидаемое значение.
 * @returns Регулярное выражение полного совпадения подписи.
 */
function formatInfoLabel(field: InfoField, value: string): RegExp {
  return new RegExp(`^\\s*${field}:\\s*${formatRegExpLiteral(value)}\\s*$`);
}

/**
 * ECU Editor чернового профиля: секция "Info" показывает Units, Min и Max обычной мапы и выбранного
 * параметра параметрической мапы; подготовка и уборка кейса AA-900739-001. Только UI (база — страница
 * AA-900730-001): черновик этого прогона создаётся через "READ-ONLY MODE" → "Create", открывается у своей
 * строки DRAFT и удаляется по id через 3dot вкладки INFO. Эталон пределов — ответ стенда на запрос данных
 * мапы, который редактор отправляет сам при выборе мапы.
 */
export class EcuMapInfoUnitsPage extends ThreeDimensionalBlendingPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит элемент ECU Editor по селектору данных кейса.
   * @param name Имя селектора.
   * @returns Локатор элемента.
   */
  getEditorElement(name: keyof typeof data.selectors): Locator {
    return this.editorPage.locator(data.selectors[name]);
  }

  /**
   * Находит видимую кнопку меню "View options" открытой мапы.
   * @returns Локатор кнопки.
   */
  get viewOptionsButton(): Locator {
    return this.getEditorElement('viewOptions').filter({ visible: true }).first();
  }

  /**
   * Находит подпись секции "Info" с пределом мапы или параметра.
   * @param field Подпись предела: Units, Min или Max.
   * @returns Локатор подписи.
   */
  getInfoLabel(field: InfoField): Locator {
    return this.getEditorElement('infoLabels').filter({ hasText: new RegExp(`^\\s*${field}:`) });
  }

  /**
   * Находит строку параметра открытой мапы по имени.
   * @param name Имя параметра.
   * @returns Локатор строки параметра.
   */
  getParameterRow(name: string): Locator {
    return this.editorPage.locator('.parameter-table-row').filter({
      has: this.editorPage.locator('.parameter-name', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит поле ввода значения параметра открытой мапы.
   * @param name Имя параметра.
   * @returns Локатор поля ввода.
   */
  getParameterInput(name: string): Locator {
    return this.getParameterRow(name).locator('.parameter-value input');
  }

  /**
   * Начинает ожидание ответа стенда на запрос данных мапы чернового профиля, который редактор отправит
   * сам при выборе мапы в левой секции.
   * @param catalogId Id мапы в каталоге.
   * @returns Функция ожидания данных мапы внутри шага отчёта.
   */
  startMapValueWait(catalogId: number): () => Promise<MapValueBody> {
    const path = formatRegExpLiteral(`${data.api.mapValue}${this.caseDraftId}/${catalogId}`);
    const loaded = this.startAppResponseWait(this.editorPage, 'GET', new RegExp(`^${path}/?$`));
    return async () => {
      const response = await loaded();
      if (!response.ok()) throw new Error(`Данные мапы ${catalogId}: HTTP ${response.status()}`);
      return (await response.json()) as MapValueBody;
    };
  }

  /**
   * Выбирает мапу верхнего уровня дерева "ECM MAPS" и дожидается её заголовка.
   * @param name Имя мапы.
   */
  async selectMap(name: string): Promise<void> {
    await this.expandTreeNode(
      this.mapRoot.locator('.nav-menu-header-container'),
      this.mapRoot.locator('[id$="_groups"]').first(),
    );
    const header = this.openedMapName.filter({ hasText: formatExactText(name) });
    const title = this.getTreeNode([name]).locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await header.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает обычную мапу кейса в левой секции и возвращает её Units, Min и Max из данных, которые
   * редактор получил от стенда при выборе.
   * @returns Пределы мапы.
   */
  async selectRegularMap(): Promise<InfoLimits> {
    const loaded = this.startMapValueWait(data.regularMap.catalogId);
    await this.selectThreeDimensionalMap();
    const body = await loaded();
    return {
      Units: (body.z?.units ?? '').trim(),
      Min: String(body.min ?? ''),
      Max: String(body.max ?? ''),
    };
  }

  /**
   * Выбирает параметрическую мапу кейса в левой секции и возвращает Units, Min и Max параметра кейса
   * из данных, которые редактор получил от стенда при выборе.
   * @returns Пределы параметра.
   */
  async selectParameterMap(): Promise<InfoLimits> {
    const { parameterMap } = data;
    const loaded = this.startMapValueWait(parameterMap.catalogId);
    await this.selectMap(parameterMap.name);
    const body = await loaded();
    const parameter = body.parameters?.find((item) => item.name === parameterMap.parameter.name);
    return {
      Units: (parameter?.n?.units ?? '').trim(),
      Min: String(parameter?.min ?? ''),
      Max: String(parameter?.max ?? ''),
    };
  }

  /**
   * Открывает меню "View options" или закрывает его и дожидается нужного состояния меню. Только что
   * открытый редактор обрабатывает нажатия с задержкой, поэтому повторное нажатие — только если
   * состояние меню не сменилось за время ожидания.
   * @param open true — открыть меню, false — закрыть.
   */
  async toggleViewOptions(open: boolean): Promise<void> {
    const button = this.viewOptionsButton;
    const label = this.getEditorElement('infoOptionLabel');
    await test.step(`Нажать кнопку меню View options [открыть=${open}]`, () =>
      expect(async () => {
        if ((await label.isVisible()) !== open)
          await button.click({ timeout: data.treeClickTimeoutMs });
        await label.waitFor({
          state: open ? 'visible' : 'hidden',
          timeout: data.treeClickTimeoutMs,
        });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Открывает секцию "Info": меню "View options" → флажок "Info" включается, если выключен (нажатие на
   * включённый флажок закрыло бы секцию), меню закрывается, секция "Info" видна.
   */
  async openInfoSection(): Promise<void> {
    const option = this.getEditorElement('infoOption');
    await this.toggleViewOptions(true);
    if (!(await option.isChecked())) await this.click(this.getEditorElement('infoOptionLabel'));
    await test.step(`Дождаться включения флажка [локатор=${option}]`, () =>
      expect(option).toBeChecked({ timeout: data.treeClickTimeoutMs }));
    await this.toggleViewOptions(false);
    await this.waitForEditorElement(this.getEditorElement('infoSection'));
  }

  /**
   * Выбирает параметр параметрической мапы по имени и дожидается его выделения.
   * @param name Имя параметра.
   */
  async selectParameter(name: string): Promise<void> {
    const selected = this.getEditorElement('selectedParameterName').filter({
      hasText: formatExactText(name),
    });
    const title = this.getParameterRow(name).locator('.parameter-name');
    await test.step(`Выбрать параметр мапы [параметр=${name}]`, () =>
      expect(async () => {
        if (!(await selected.isVisible())) await title.click({ timeout: data.treeClickTimeoutMs });
        await selected.waitFor({ state: 'visible', timeout: data.treeClickTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Проверяет, что эталон непустой: иначе сравнение с секцией "Info" было бы пустым.
   * @param limits Пределы мапы или параметра.
   * @param owner Чьи пределы (для сообщения).
   */
  async checkLimitsPresent(limits: InfoLimits, owner: string): Promise<void> {
    for (const field of data.infoFields)
      await this.checkPattern(limits[field], /\S/, `${field} ${owner} в данных мапы`);
  }

  /**
   * Проверяет подписи Units, Min и Max секции "Info" отдельными проверками.
   * @param limits Ожидаемые пределы.
   * @param expected Пункт Expected results.
   */
  async checkInfoLimits(limits: InfoLimits, expected: string): Promise<void> {
    await this.checkVisibility(this.getEditorElement('infoSection'), expected);
    for (const field of data.infoFields) {
      await this.checkElementCount(this.getInfoLabel(field), 1, expected);
      await this.checkText(
        this.getInfoLabel(field),
        formatInfoLabel(field, limits[field]),
        expected,
      );
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, черновой профиль этого прогона открыт в ECU Editor.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openCaseDraftInEditor();
    await this.checkText(this.editorProfileName, formatExactText(this.caseCopyName));
  }

  /**
   * Сценарий AA-900739-001: в ECU Editor чернового профиля выбирается мапа "Torque to Fuel Qty (EOM0)",
   * открывается "Info" — видны Units, Min и Max мапы; затем выбирается мапа "Vehicle Speed Limits" и её
   * параметр со значением 81, открывается "Info" — видны Units, Min и Max выбранного параметра.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkMapInfoUnits({
    mapInfoUnitsPage: page,
    expectedResult,
  }: MapInfoUnitsFixtures): Promise<void> {
    const { regularMap, parameterMap, expected } = data;
    const { parameter } = parameterMap;

    // Шаг 1: выбрать мапу "Torque to Fuel Qty (EOM0)" в левой секции.
    const mapLimits = await page.selectRegularMap();
    await page.checkText(page.openedMapName, formatExactText(regularMap.name));
    await page.checkLimitsPresent(mapLimits, regularMap.name);

    // Шаг 2: открыть "Info"; 2.1 — в "Info" Units, Min и Max выбранной мапы.
    await page.openInfoSection();
    await page.checkInfoLimits(mapLimits, expected.mapInfo);

    // Шаг 3: выбрать мапу "Vehicle Speed Limits" и в ней параметр со значением 81.
    const parameterLimits = await page.selectParameterMap();
    await page.checkText(page.openedMapName, formatExactText(parameterMap.name));
    await page.checkValue(page.getParameterInput(parameter.name), parameter.value);
    await page.selectParameter(parameter.name);
    await page.checkLimitsPresent(parameterLimits, parameter.name);

    // Шаг 4: открыть "Info"; 4.1 — в "Info" Units, Min и Max выбранного параметра (подпись — его имя).
    await page.openInfoSection();
    await page.checkText(
      page.getEditorElement('infoLabels').first(),
      formatExactText(parameter.name),
      expected.parameterInfo,
    );
    // expectedResult — текст пункта 4.1 из uiExpectedResults.json.
    await page.checkInfoLimits(parameterLimits, expectedResult);
  }
}
