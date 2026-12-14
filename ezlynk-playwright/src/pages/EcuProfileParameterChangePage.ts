import { test, type Response } from '@playwright/test';
import { ECU_PROFILE_PARAMETER_CHANGE as data } from '../testdata/ecuProfileParameterChange.js';
import { EcuProfileParameterMapPage } from './EcuProfileParameterMapPage.js';

type ParameterChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileParameterChangeFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor чернового профиля: замена значений параметров параметрической мапы
 * "Vehicle Speed Limits"; подготовка и уборка кейса AA-900711-001.
 */
export class EcuProfileParameterChangePage extends EcuProfileParameterMapPage {
  /**
   * Возвращает имя чернового профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Заменяет значение параметра открытой мапы и дожидается ответа стенда на сохранение.
   * @param name Имя параметра.
   * @param value Новое значение.
   * @returns Ответ стенда на сохранение значения.
   */
  async applyNamedParameterValue(name: string, value: string): Promise<Response> {
    const prefix = `${data.api.mapValue}${this.caseCopyId}/`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    const input = this.getParameterInput(name);
    await this.fill(input, value);
    await this.press(input, 'Enter');
    return test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
  }

  /**
   * Сценарий AA-900711-001: черновой профиль открывается в ECU Editor, выбирается параметрическая
   * мапа "Vehicle Speed Limits", значения параметров 81 и 112 заменяются на 85 и 110.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkParameterMapChange({
    parameterChangePage: page,
    expectedResult,
  }: ParameterChangeFixtures): Promise<void> {
    const { map, expected } = data;

    // Шаг 1: открыть черновой профиль в ECU Editor; 1.1 — режим редактирования.
    await page.openDraftInEditor();
    await page.checkText(
      page.editorProfileName,
      formatExactText(page.caseCopyName),
      expected.editMode,
    );
    await page.checkElementCount(page.readOnlyButton, 0, expected.editMode);
    // Контейнер статуса сохранения выводится только вне режима Read-only.
    await page.checkElementCount(page.editStatus, 1, expected.editMode);

    // Шаг 2: выбрать мапу "Vehicle Speed Limits"; 2.1 — параметрическая мапа со значениями 81 и 112.
    await page.selectMap(map.name);
    await page.checkText(page.openedMapName, formatExactText(map.name), expected.parameterMap);
    await page.checkElementCount(page.parameterRows, map.parameters.length, expected.parameterMap);
    for (const parameter of map.parameters)
      await page.checkValue(
        page.getParameterInput(parameter.name),
        parameter.initialValue,
        expected.parameterMap,
      );

    // Шаг 3: заменить 81 и 112 на 85 и 110; 3.1 — параметры имеют значения 85 и 110.
    for (const parameter of map.parameters) {
      const response = await page.applyNamedParameterValue(parameter.name, parameter.newValue);
      await page.checkEqual(
        response.ok(),
        true,
        `сохранение "${parameter.name}" принято стендом`,
        expected.changedValues,
      );
    }
    for (const parameter of map.parameters)
      await page.checkValue(
        page.getParameterInput(parameter.name),
        parameter.newValue,
        expected.changedValues,
      );
    const stored = await page.readProfileParameterValues();
    await page.checkDeepEqual(
      map.parameters.map((parameter) => stored[parameter.name]),
      map.parameters.map((parameter) => Number(parameter.newValue)),
      `сохранённые значения параметров "${map.name}"`,
      expectedResult,
    );
  }
}
