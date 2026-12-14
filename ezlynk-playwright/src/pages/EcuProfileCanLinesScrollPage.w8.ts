import { expect, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_LINES_SCROLL as data } from '../testdata/ecuProfileCanLinesScroll.w8.js';
import { EcuProfileCanAddLinePage } from './EcuProfileCanAddLinePage.w8.js';

type CanLinesScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanLinesScrollFixtures.w8.js').test>[2]
>[0];

/** Состояние прокрутки области строк: overflow-y, высота содержимого, видимая высота, сдвиг. */
type LinesScrollState = {
  overflowY: string;
  scrollHeight: number;
  clientHeight: number;
  scrollTop: number;
};

/**
 * Вертикальный скролл области строк шага "2. Add command" визарда CAN-команды (AA-900390-001): подготовка
 * копии "AA-900390 CAN" без команд, строки до "Line N" без скролла, уборка.
 */
export class EcuProfileCanLinesScrollPage extends EcuProfileCanAddLinePage {
  /** Id копии "AA-900390 CAN" этого прогона. */
  linesScrollProfileId: number | undefined;

  /** Номер N последней строки, при которой ещё нет скролла. */
  lastLineWithoutScroll = 0;

  /** Момент последнего клика "+ Add line" или "Next" (performance.now()) для задержки app-button. */
  lastClickAt = 0;

  /**
   * Находит прокручиваемую область строк команды видимого шага.
   * @returns Локатор области строк.
   */
  get linesScrollArea(): Locator {
    return this.activeWizardStep.locator(
      'app-edit-command-lines .scrollbar-command-lines > .scrollbar',
    );
  }

  /**
   * Находит ячейку названия последней строки.
   * @returns Локатор ячейки названия.
   */
  get lastLineNameCell(): Locator {
    return this.commandLines.last().locator('.line-number-cell');
  }

  /**
   * Находит строку команды по номеру.
   * @param index Номер строки (с 1).
   * @returns Локатор строки.
   */
  findLine(index: number): Locator {
    return this.commandLines.nth(index - 1);
  }

  /**
   * Читает состояние прокрутки области строк после отрисовки кадра.
   * @returns overflow-y, scrollHeight, clientHeight и scrollTop области.
   */
  async readLinesScrollState(): Promise<LinesScrollState> {
    return this.linesScrollArea.evaluate(async (area) => {
      // Ждём два кадра: высота области задаётся стилем после отрисовки новой строки.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {
        overflowY: getComputedStyle(area).overflowY,
        scrollHeight: area.scrollHeight,
        clientHeight: area.clientHeight,
        scrollTop: area.scrollTop,
      };
    });
  }

  /**
   * Определяет, показывает ли область строк вертикальный скролл.
   * @param state Состояние прокрутки области.
   * @returns true, если область прокручивается по вертикали и содержимое выше области.
   */
  hasVerticalScroll(state: LinesScrollState): boolean {
    return (
      data.scrollOverflowValues.includes(state.overflowY) && state.scrollHeight > state.clientHeight
    );
  }

  /**
   * Нажимает "+ Add line" после задержки app-button и дожидается нового числа строк.
   * @param expectedCount Число строк после клика.
   */
  async addLine(expectedCount: number): Promise<void> {
    await this.waitForButtonClickDelay(this.lastClickAt);
    await this.click(this.addLineButton);
    this.lastClickAt = await this.page.evaluate(() => performance.now());
    await this.checkElementCount(this.commandLines, expectedCount);
  }

  /**
   * Открывает визард "+ Add command", вводит NAME "AA-900390 cmd" и переходит на шаг "2. Add command"
   * с одной строкой "Line 1".
   */
  async openStep2WithName(): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    this.lastClickAt = await this.clickNext();
    await this.checkText(this.activeStepTitle, data.step2Title);
    await this.checkElementCount(this.commandLines, 1);
  }

  /**
   * Пробным визардом определяет N — последнюю строку без скролла при текущем окне; визард закрывается
   * без сохранения.
   * @returns Номер N.
   */
  async findLastLineWithoutScroll(): Promise<number> {
    await this.openStep2WithName();
    let count = 1;
    while (!this.hasVerticalScroll(await this.readLinesScrollState())) {
      if (count >= data.maxProbeLines) {
        throw new Error(`Скролл не появился после ${count} строк`);
      }
      count += 1;
      await this.addLine(count);
    }
    await this.closeWizardIfOpen();
    if (count < 2) throw new Error('Скролл виден уже при одной строке "Line 1"');
    return count - 1;
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900390 CAN" без CAN-команд, визард "+ Add command",
   * NAME "AA-900390 cmd", "Next", строки кнопкой "+ Add line" до "Line N" без скролла.
   */
  async prepareCanLinesScrollCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.linesScrollProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.linesScrollProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'определение N пробным визардом';
    this.lastLineWithoutScroll = await this.findLastLineWithoutScroll();
    this.preparationStage = `строки до "Line ${this.lastLineWithoutScroll}"`;
    await this.openStep2WithName();
    for (let count = 2; count <= this.lastLineWithoutScroll; count += 1) {
      await this.addLine(count);
    }
    await this.checkText(this.lastLineNameCell, data.formatLineName(this.lastLineWithoutScroll));
    await this.checkEqual(
      this.hasVerticalScroll(await this.readLinesScrollState()),
      false,
      `скролл области строк при "Line ${this.lastLineWithoutScroll}"`,
    );
  }

  /**
   * Проверяет, что у области строк есть вертикальный скролл: overflow-y auto/scroll и содержимое выше
   * области; повторяет чтение, пока стенд дорисовывает строку.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkLinesScrollShown(expectedResult: string): Promise<void> {
    await this.verify(
      `Проверить вертикальный скролл области строк [overflow=${data.scrollOverflowValues.join('|')}]`,
      async () => {
        const state = await this.readLinesScrollState();
        expect(data.scrollOverflowValues, 'overflow-y области строк').toContain(state.overflowY);
        expect(state.scrollHeight, 'высота содержимого больше высоты области').toBeGreaterThan(
          state.clientHeight,
        );
      },
      expectedResult,
    );
  }

  /**
   * Прокручивает область строк колесом мыши в сторону от текущего края.
   * @returns Сдвиг области до прокрутки.
   */
  async scrollLinesByWheel(): Promise<number> {
    const { scrollTop } = await this.readLinesScrollState();
    const deltaY = scrollTop > 0 ? -data.wheelDeltaY : data.wheelDeltaY;
    await this.hover(this.linesScrollArea);
    await this.performAction(`Прокрутить область строк колесом [deltaY=${deltaY}]`, () =>
      this.page.mouse.wheel(0, deltaY),
    );
    return scrollTop;
  }

  /**
   * Проверяет, что колесо мыши сдвинуло содержимое области строк.
   * @param scrollTopBefore Сдвиг области до прокрутки.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkLinesScrolled(scrollTopBefore: number, expectedResult: string): Promise<void> {
    await this.verify(
      `Проверить прокрутку области строк [scrollTopДо=${scrollTopBefore}]`,
      async () => {
        const { scrollTop } = await this.readLinesScrollState();
        expect(scrollTop, 'сдвиг области строк после прокрутки колесом').not.toBe(scrollTopBefore);
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900390-001: при строках до "Line N" без скролла "+ Add line" добавляет "Line N + 1" под
   * последней строкой, и в области строк появляется вертикальный скролл.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanLinesScroll({
    canLinesScrollPage: page,
    expectedResult,
  }: CanLinesScrollFixtures): Promise<void> {
    const lastIndex = page.lastLineWithoutScroll;
    const newIndex = lastIndex + 1;

    // Шаг 1: нажать "+ Add line".
    await page.waitForButtonClickDelay(page.lastClickAt);
    await page.click(page.addLineButton);

    // Проверка 1.1: под последней строкой добавляется строка "Line N + 1".
    await page.checkElementCount(page.commandLines, newIndex, data.expected.newLine);
    await page.checkText(
      page.lastLineNameCell,
      data.formatLineName(newIndex),
      data.expected.newLine,
    );
    await page.checkDeepEqual(
      await page.readLineNames(),
      Array.from({ length: newIndex }, (_, index) => data.formatLineName(index + 1)),
      'названия строк сверху вниз',
      data.expected.newLine,
    );
    await page.checkBelow(
      await page.readLineTop(page.findLine(lastIndex)),
      await page.readLineTop(page.findLine(newIndex)),
      `верх строки "Line ${lastIndex}" выше верха строки "Line ${newIndex}"`,
      data.expected.newLine,
    );

    // Проверка 1.2: в области строк визарда появляется вертикальный скролл.
    await page.checkLinesScrollShown(data.expected.scroll);
    const scrollTopBefore = await page.scrollLinesByWheel();
    await page.checkLinesScrolled(scrollTopBefore, expectedResult);
  }
}
