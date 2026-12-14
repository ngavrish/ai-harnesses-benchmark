import { test, type Locator } from '@playwright/test';
import { ECU_MAP_INFO_UNITS as data } from '../testdata/ecuMapInfoUnits.js';
import { THREE_DIMENSIONAL_POINT_SELECTION as plotData } from '../testdata/threeDimensionalPointSelection.js';
import { expect } from '../ui/failureEvidence.js';
import { ThreeDimensionalPointSelectionPage } from './ThreeDimensionalPointSelectionPage.js';

type MapInfoUnitsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuMapInfoUnitsFixtures.js').test>[2]
>[0];

/** Подпись предела в секции "Info". */
type InfoField = (typeof data.infoFields)[number];

/** Units, Min и Max мапы или параметра в данных профиля. */
type InfoLimits = Record<InfoField, string>;

/** Данные мапы профиля, которые хранит стенд: пределы мапы, единицы значений, параметры. */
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
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Формирует ожидаемый текст подписи секции "Info" вида "Units: mm3" (пробелы вокруг значения любые).
 * @param field Подпись предела.
 * @param value Ожидаемое значение.
 * @returns Регулярное выражение полного совпадения подписи.
 */
function formatInfoLabel(field: InfoField, value: string): RegExp {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\s*${field}:\\s*${escaped}\\s*$`);
}

/**
 * ECU Editor чернового профиля: секция "Info" показывает Units, Min и Max обычной мапы и выбранного
 * параметра параметрической мапы; подготовка и уборка кейса AA-900739-001. Черновой профиль (копия
 * "AAT-REAL pub 5") и выбор мапы "Torque to Fuel Qty (EOM0)" — как в AA-900723-001.
 */
export class EcuMapInfoUnitsPage extends ThreeDimensionalPointSelectionPage {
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
          await button.click({ timeout: plotData.treeClickTimeoutMs });
        await label.waitFor({
          state: open ? 'visible' : 'hidden',
          timeout: plotData.treeClickTimeoutMs,
        });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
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
      expect(option).toBeChecked({ timeout: plotData.treeClickTimeoutMs }));
    await this.toggleViewOptions(false);
    await this.waitForEditorElement(this.getEditorElement('infoSection'));
  }

  /**
   * Читает данные мапы чернового профиля через API стенда (запрос требует xsrf-заголовок).
   * @param catalogId Id мапы в каталоге.
   * @returns Данные мапы.
   */
  async readMapValue(catalogId: number): Promise<MapValueBody> {
    const path = `${data.api.mapValue}${this.caseCopyId}/${catalogId}`;
    return test.step(`Прочитать данные мапы профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Данные мапы: HTTP ${response.status}`);
        return (await response.json()) as MapValueBody;
      }, path));
  }

  /**
   * Читает Units, Min и Max обычной мапы кейса из данных профиля.
   * @returns Пределы мапы.
   */
  async readRegularMapLimits(): Promise<InfoLimits> {
    const body = await this.readMapValue(data.regularMap.catalogId);
    return {
      Units: (body.z?.units ?? '').trim(),
      Min: String(body.min ?? ''),
      Max: String(body.max ?? ''),
    };
  }

  /**
   * Читает Units, Min и Max параметра кейса параметрической мапы из данных профиля.
   * @returns Пределы параметра.
   */
  async readParameterLimits(): Promise<InfoLimits> {
    const body = await this.readMapValue(data.parameterMap.catalogId);
    const parameter = body.parameters?.find(
      (item) => item.name === data.parameterMap.parameter.name,
    );
    return {
      Units: (parameter?.n?.units ?? '').trim(),
      Min: String(parameter?.min ?? ''),
      Max: String(parameter?.max ?? ''),
    };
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
        if (!(await selected.isVisible()))
          await title.click({ timeout: plotData.treeClickTimeoutMs });
        await selected.waitFor({ state: 'visible', timeout: plotData.treeClickTimeoutMs });
      }).toPass({ timeout: plotData.editorTimeoutMs }));
  }

  /**
   * Проверяет, что эталон из данных профиля непустой: иначе сравнение с секцией "Info" было бы пустым.
   * @param limits Пределы мапы или параметра.
   * @param owner Чьи пределы (для сообщения).
   */
  async checkLimitsPresent(limits: InfoLimits, owner: string): Promise<void> {
    for (const field of data.infoFields)
      await this.checkPattern(limits[field], /\S/, `${field} ${owner} в данных профиля`);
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
   * Открывает черновой профиль в ECU Editor из списка DRAFT. Стенд иногда не показывает только что
   * созданную копию в списке DRAFT (строка не подгружается); тогда вкладка редактора открывается по
   * маршруту редактора этой копии — так же, как её открывает "Open in Editor".
   */
  override async openDraftInEditor(): Promise<void> {
    try {
      await super.openDraftInEditor();
      return;
    } catch (error) {
      if (this.editorPageIfOpen) throw error;
    }
    const path = `${data.routes.editor}${this.caseCopyId}`;
    const editor = await this.page.context().newPage();
    this.attachEditor(editor);
    await test.step(`Открыть вкладку ECU Editor по маршруту [путь=${path}]`, () =>
      editor.goto(new URL(path, this.page.url()).toString(), {
        waitUntil: 'load',
        timeout: plotData.editorTimeoutMs,
      }));
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Выполняет Preconditions: вход техником A, черновой профиль этого прогона открыт в ECU Editor.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.openDraftInEditor();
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
    await page.selectThreeDimensionalMap();
    await page.checkText(page.openedMapName, formatExactText(regularMap.name));
    const mapLimits = await page.readRegularMapLimits();
    await page.checkLimitsPresent(mapLimits, regularMap.name);

    // Шаг 2: открыть "Info"; 2.1 — в "Info" Units, Min и Max выбранной мапы.
    await page.openInfoSection();
    await page.checkInfoLimits(mapLimits, expected.mapInfo);

    // Шаг 3: выбрать мапу "Vehicle Speed Limits" и в ней параметр со значением 81.
    await page.selectMap(parameterMap.name);
    await page.checkText(page.openedMapName, formatExactText(parameterMap.name));
    await page.checkValue(page.getParameterInput(parameter.name), parameter.value);
    await page.selectParameter(parameter.name);
    const parameterLimits = await page.readParameterLimits();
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
