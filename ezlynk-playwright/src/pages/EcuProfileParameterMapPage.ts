import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_PARAMETER_MAP as data } from '../testdata/ecuProfileParameterMap.js';
import { EcuProfileDraftEditorPage } from './EcuProfileDraftEditorPage.js';

type ParameterMapFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileParameterMapFixtures.js').test>[2]
>[0];

type MapValueBody = { parameters?: Array<{ name: string; n?: { data: number } | null }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: параметрическая мапа "Vehicle Speed Limits" с параметрами
 * и их значениями из конфигурации профиля; подготовка и уборка кейса AA-900710-001.
 */
export class EcuProfileParameterMapPage extends EcuProfileDraftEditorPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит строки параметров открытой мапы.
   * @returns Локатор строк параметров.
   */
  get parameterRows(): Locator {
    return this.editorPage.locator('.parameter-table-row');
  }

  /**
   * Находит поле значения параметра открытой мапы.
   * @param name Имя параметра.
   * @returns Локатор поля ввода значения.
   */
  getParameterInput(name: string): Locator {
    return this.getParameterValue(name).locator('input');
  }

  /**
   * Читает значения параметров мапы чернового профиля через API стенда (запрос требует xsrf-заголовок).
   * @returns Значения параметров по имени, округлённые до целого.
   */
  async readProfileParameterValues(): Promise<Record<string, number | undefined>> {
    const path = `${data.api.mapValue}${this.caseCopyId}/${data.map.catalogId}`;
    const body = await test.step(`Прочитать значения мапы профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Значения мапы: HTTP ${response.status}`);
        return (await response.json()) as MapValueBody;
      }, path));
    const values: Record<string, number | undefined> = {};
    for (const parameter of body.parameters ?? [])
      values[parameter.name] = parameter.n ? Math.round(parameter.n.data) : undefined;
    return values;
  }

  /**
   * Закрывает ECU Editor кнопкой "Exit" без сохранения изменений. Вкладка закрывается прямо во время
   * клика, и Playwright тогда сообщает о закрытой странице: это успех, если вкладка действительно закрыта.
   */
  override async closeEditorWithExit(): Promise<void> {
    const editor = this.editorPageIfOpen;
    if (!editor) return;
    try {
      await super.closeEditorWithExit();
    } catch (error) {
      if (!editor.isClosed()) throw error;
    }
  }

  /**
   * Выполняет вход техником A. Если стенд не довёл вход до портала (завис на транзитной странице
   * после "Access now" или потерял клик "Log in"), сбрасывает cookies и входит заново.
   */
  override async logIn(): Promise<void> {
    try {
      await super.logIn();
      return;
    } catch (error) {
      if (new URL(this.page.url()).pathname.startsWith('/wp/')) throw error;
    }
    await test.step(`Очистить cookies сессии [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.context().clearCookies());
    await super.logIn();
  }

  /**
   * Сценарий AA-900710-001: черновой профиль открывается в ECU Editor, в левой секции выбирается
   * параметрическая мапа "Vehicle Speed Limits"; проверяются её параметры и их значения.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkParameterMapValues({
    parameterMapPage: page,
    expectedResult,
  }: ParameterMapFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(page.caseCopyName));

    // Шаг 2: выбрать мапу "Vehicle Speed Limits" в левой секции; 2.1 — мапа открыта, видны
    // её параметры и значения из конфигурации профиля.
    await page.selectMap(map.name);
    await page.checkText(page.openedMapName, formatExactText(map.name), expected.parameterMap);
    await page.checkElementCount(page.parameterRows, map.parameters.length, expected.parameterMap);
    const stored = await page.readProfileParameterValues();
    for (const parameter of map.parameters) {
      await page.checkVisibility(page.getParameterRow(parameter.name), expected.parameterMap);
      await page.checkValue(
        page.getParameterInput(parameter.name),
        parameter.value,
        expected.parameterMap,
      );
    }
    // Значения в полях — из конфигурации профиля: те же значения хранит стенд для этого профиля.
    await page.checkDeepEqual(
      map.parameters.map((parameter) => stored[parameter.name]),
      map.parameters.map((parameter) => Number(parameter.value)),
      `значения параметров "${map.name}" в конфигурации профиля`,
      expectedResult,
    );
  }
}
