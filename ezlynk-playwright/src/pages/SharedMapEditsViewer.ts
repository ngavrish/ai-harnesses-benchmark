import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_SHARED_MAP_EDITS as data } from '../testdata/ecuProfileSharedMapEdits.js';
import { EcuProfileMapEditsPage } from './EcuProfileMapEditsPage.js';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
export function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor профиля 1 кейса AA-900762-001 в режиме только чтения (опубликованный профиль техника A
 * или профиль, расшаренный технику B): мапы "Vehicle Speed Limits" и "Torque to Fuel Qty (EOM0)".
 * Дерево мап, выбор 3D-мапы и ячейки — как в AA-900759-001.
 */
export class SharedMapEditsViewer extends EcuProfileMapEditsPage {
  /**
   * Возвращает имя профиля 1 кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.profileName;
  }

  /**
   * Связывает просмотр с открытой вкладкой ECU Editor и дожидается дерева мап.
   * @param editor Вкладка редактора.
   */
  async attachOpenedEditor(editor: Page): Promise<void> {
    this.attachEditor(editor);
    const path = new URL(editor.url()).pathname;
    await test.step(`Дождаться адреса ECU Editor [путь=${path}]`, () =>
      editor.waitForURL((url) => url.pathname.startsWith(data.routes.editor), {
        timeout: data.editorTimeoutMs,
      }));
    await this.waitForEditorElement(this.mapRoot.locator('.nav-menu-header-container'));
  }

  /**
   * Находит значение параметра открытой мапы в режиме только чтения (текст вместо поля ввода).
   * @param name Имя параметра.
   * @returns Локатор текста значения.
   */
  getParameterText(name: string): Locator {
    return this.getParameterValue(name).locator('[parameter-input] span');
  }

  /**
   * Проверяет правки мапы 1 и ячейки строки 600 RPM мапы 2 в столбцах 11 и 37; столбец 74
   * проверяет вызывающий сценарий (последняя проверка кейса для техника A).
   * @param expected Текст пункта 3.1 для названия шагов проверки.
   */
  async checkMapEditsShown(expected: string): Promise<void> {
    const { speedLimits, fuelQuantity } = data;
    await this.selectMap(speedLimits.name);
    for (const parameter of speedLimits.parameters)
      await this.checkText(
        this.getParameterText(parameter.name),
        formatExactText(parameter.newValue),
        expected,
      );
    await this.openFuelQuantityMap();
    const saved = formatExactText(fuelQuantity.newValue);
    const y = fuelQuantity.row.y;
    await this.checkText(this.getPointCell({ x: 1, y }), saved, expected);
    await this.checkText(this.getPointCell({ x: 2, y }), saved, expected);
  }

  /**
   * Находит ячейку строки 600 RPM в столбце 74 мапы "Torque to Fuel Qty (EOM0)".
   * @returns Локатор ячейки.
   */
  get lastFuelRowCell(): Locator {
    return this.getPointCell({ x: 3, y: data.fuelQuantity.row.y });
  }
}
