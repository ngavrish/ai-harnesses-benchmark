import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_DRAG_LABEL as data } from '../testdata/ecuProfileDragLabel.js';
import { ECU_PROFILE_BULK_MOVE_MODAL as scroll } from '../testdata/ecuProfileBulkMoveModal.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBulkMoveModalPage } from './EcuProfileBulkMoveModalPage.js';

type DragLabelFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDragLabelFixtures.js').test>[2]
>[0];

/** Корень Cal ID на вкладке PUBLIC: метка перетаскивания строки (кейс AA-900576-001). */
export class EcuProfileDragLabelPage extends EcuProfileBulkMoveModalPage {
  /** Точка, в которой нажата кнопка мыши, пока перетаскивание не завершено (для Cleanup). */
  dragOrigin: { x: number; y: number } | null = null;

  /**
   * Находит строку профиля "AAT-REAL pub 5" (в том же корне есть папка с таким же именем).
   * @returns Локатор строки профиля.
   */
  get profileRow(): Locator {
    return this.page
      .locator('app-table-body app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({
        has: this.page.locator(`.profile-name-link[title="${data.profileName}"]`),
      });
  }

  /**
   * Находит строку папки "AAT-REAL Target folder".
   * @returns Локатор строки папки.
   */
  get folderRow(): Locator {
    return this.page
      .locator('app-table-body app-table-body-row[test-id^="ecu_folder_id_"]')
      .filter({
        has: this.page.locator(`.profile-name-link[title="${data.folderName}"]`),
      });
  }

  /**
   * Находит текст метки перетаскивания под указателем.
   * @returns Локатор текста метки.
   */
  get dragLabel(): Locator {
    return this.page.locator('.cdk-drag-preview .preview-text');
  }

  /**
   * Прокручивает таблицу, пока бесконечная прокрутка не подгрузит строку.
   * @param row Строка таблицы.
   * @param name Имя элемента для названия шага.
   */
  async scrollToRow(row: Locator, name: string): Promise<void> {
    await test.step(`Прокрутить таблицу до строки [элемент=${name}]`, async () => {
      await expect(async () => {
        if ((await row.count()) > 0) return;
        // Порции догружаются с повторной прокруткой, если стенд не ответил на первую.
        await this.scrollToListRow(row.first());
        await expect(row.first()).toBeAttached({ timeout: scroll.scrollWaitMs });
      }).toPass({ timeout: scroll.loadTimeoutMs });
    });
  }

  /**
   * Нажимает кнопку мыши на имени в строке профиля и сдвигает указатель, не отпуская кнопку.
   */
  async startProfileDrag(): Promise<void> {
    const link = this.profileRow.locator('.profile-name-link');
    await test.step(`Выполнить начало перетаскивания [профиль=${data.profileName}]`, async () => {
      await link.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      const box = await link.boundingBox();
      if (!box) throw new Error(`Строка профиля не отображается: ${data.profileName}`);
      const origin = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await this.page.mouse.move(origin.x, origin.y);
      await this.page.mouse.down();
      this.dragOrigin = origin;
      await this.page.mouse.move(
        origin.x + data.dragStartOffsetPx,
        origin.y + data.dragStartOffsetPx,
        { steps: data.dragSteps },
      );
    });
  }

  /**
   * Возвращает указатель на исходную строку и отпускает кнопку мыши (профиль никуда не переносится).
   */
  async finishDragOverSource(): Promise<void> {
    const origin = this.dragOrigin;
    if (!origin) return;
    await test.step(`Выполнить отпускание над исходной строкой [профиль=${data.profileName}]`, async () => {
      await this.page.mouse.move(origin.x, origin.y, { steps: data.dragSteps });
      await this.page.mouse.up();
    });
    this.dragOrigin = null;
    await this.waitFor(this.page.locator('.cdk-drag-preview'), 'detached');
  }

  /**
   * Устанавливает чекбокс строки, если он ещё не установлен.
   * @param row Строка таблицы.
   */
  async ensureRowChecked(row: Locator): Promise<void> {
    const checked = row.locator('app-check-box .icon.checked');
    if (!(await checked.count())) await this.click(row.locator('app-check-box'));
    await this.waitFor(checked);
  }

  /**
   * Cleanup: снимает установленные чекбоксы у профиля и папки кейса.
   */
  async clearRowSelection(): Promise<void> {
    for (const row of [this.profileRow, this.folderRow]) {
      const checked = row.locator('app-check-box .icon.checked');
      if (!(await checked.count())) continue;
      await this.click(row.locator('app-check-box'));
      await this.checkElementCount(checked, 0);
    }
  }

  /**
   * Выполняет Preconditions: вход техником A, корень Cal ID на вкладке PUBLIC, строки профиля
   * "AAT-REAL pub 5" и папки "AAT-REAL Target folder" подгружены в таблицу.
   */
  async prepareDragLabel(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    await this.scrollToRow(this.folderRow, data.folderName);
    await this.scrollToRow(this.profileRow, data.profileName);
  }

  /**
   * Сценарий AA-900576-001: метка перетаскивания показывает имя одного профиля, а для двух
   * выбранных элементов — "2 items".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDragLabel({
    dragLabelPage: page,
    expectedResult,
  }: DragLabelFixtures): Promise<void> {
    // Шаг 1: начать перетаскивать строку профиля "AAT-REAL pub 5".
    await page.startProfileDrag();
    await page.checkText(page.dragLabel, data.singleLabel, data.expected.singleLabel);

    // Шаг 2: отпустить кнопку мыши над исходной строкой.
    await page.finishDragOverSource();

    // Шаг 3: чекбоксы у профиля "AAT-REAL pub 5" и папки "AAT-REAL Target folder".
    await page.ensureRowChecked(page.profileRow);
    await page.ensureRowChecked(page.folderRow);
    await page.checkText(page.actionsBar, data.multipleSelected);

    // Шаг 4: начать перетаскивать строку профиля "AAT-REAL pub 5".
    await page.startProfileDrag();
    await page.checkText(page.dragLabel, data.multipleLabel, expectedResult);
  }
}
