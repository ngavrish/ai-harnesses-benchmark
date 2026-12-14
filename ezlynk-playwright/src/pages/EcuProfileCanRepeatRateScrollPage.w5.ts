import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_REPEAT_RATE_SCROLL as data } from '../testdata/ecuProfileCanRepeatRateScroll.w5.js';
import { EcuProfileCanDisclaimerBasePage } from './EcuProfileCanDisclaimerBasePage.js';

type CanRepeatRateScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanRepeatRateScrollFixtures.w5.js').test>[2]
>[0];

/** Снимок области списка интервалов: подписи плашек сверху вниз, их видимость и размеры прокрутки. */
type RateListState = {
  names: string[];
  visible: boolean[];
  overflowY: string;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
};

/**
 * Прокрутка списка на шаге "3. Select repeat rate" визарда CAN-команды (AA-900395-001): подготовка копии
 * "AA-900395 CAN" без команд, шаг "2. Add command" с заполненной строкой "Line 1", уборка своей копии по id.
 * Работает только через UI: исходный профиль ищется прокруткой списка PUBLIC с догрузкой порций.
 */
export class EcuProfileCanRepeatRateScrollPage extends EcuProfileCanDisclaimerBasePage {
  /** Id копии "AA-900395 CAN" этого прогона. */
  rateScrollProfileId: number | undefined;

  /** Момент последнего клика "Next" (performance.now()) для задержки app-button. */
  private rateScrollNextAt = 0;

  /**
   * Находит область списка временных интервалов активного шага.
   * @returns Локатор области списка.
   */
  get repeatRateList(): Locator {
    return this.activeWizardStep.locator(data.rateListSelector);
  }

  /**
   * Находит плашки временных интервалов в области списка.
   * @returns Локатор плашек.
   */
  get repeatRateBlocks(): Locator {
    return this.repeatRateList.locator(data.rateBlockSelector);
  }

  /**
   * Находит плашку интервала по подписи.
   * @param name Подпись интервала ("2 s").
   * @returns Локатор плашки.
   */
  findRateBlock(name: string): Locator {
    return this.repeatRateBlocks.filter({
      has: this.page.locator(data.rateValueSelector, {
        hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`),
      }),
    });
  }

  /**
   * Нажимает "Next" активного шага и запоминает момент клика.
   */
  async clickRateScrollNext(): Promise<void> {
    await this.click(this.getStepButton(data.nextButton));
    this.rateScrollNextAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается, пока с прошлого клика "Next" пройдёт задержка app-button.
   */
  async waitForNextClickDelay(): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ from, ms }) => performance.now() - from >= ms, {
        from: this.rateScrollNextAt,
        ms: data.buttonClickDelayMs,
      });
    });
  }

  /**
   * Читает подписи плашек, их видимость внутри области списка и параметры прокрутки области.
   * @returns Снимок области списка.
   */
  readRateListState(): Promise<RateListState> {
    return test.step(`Прочитать плашки интервалов [локатор=${this.repeatRateList}]`, () =>
      this.repeatRateList.evaluate(
        (list, selectors) => {
          const area = list.getBoundingClientRect();
          const blocks = [...list.querySelectorAll(selectors.block)];
          return {
            names: blocks.map(
              (block) => block.querySelector(selectors.value)?.textContent?.trim() ?? '',
            ),
            visible: blocks.map((block) => {
              const box = block.getBoundingClientRect();
              return box.height > 0 && box.top >= area.top - 1 && box.bottom <= area.bottom + 1;
            }),
            overflowY: getComputedStyle(list).overflowY,
            scrollTop: list.scrollTop,
            scrollHeight: list.scrollHeight,
            clientHeight: list.clientHeight,
          };
        },
        { block: data.rateBlockSelector, value: data.rateValueSelector },
      ));
  }

  /**
   * Прокручивает список интервалов колесом мыши вниз до конца.
   */
  async scrollRateListDown(): Promise<void> {
    await this.hover(this.repeatRateList);
    for (let attempt = 0; attempt < data.maxWheelSteps; attempt += 1) {
      const state = await this.readRateListState();
      if (state.scrollTop + state.clientHeight >= state.scrollHeight - 1) return;
      await test.step(`Прокрутить список колесом мыши [пикселей=${data.wheelStepPx}]`, () =>
        this.page.mouse.wheel(0, data.wheelStepPx));
      const list = await this.repeatRateList.elementHandle();
      await test.step(`Дождаться прокрутки списка [исходныйScrollTop=${state.scrollTop}]`, () =>
        this.page.waitForFunction(({ element, top }) => (element?.scrollTop ?? 0) > top, {
          element: list,
          top: state.scrollTop,
        }));
    }
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900395 CAN" без CAN-команд, визард "+ Add command", NAME
   * "AA-900395 cmd", "Next", Line 1: Arb id "7E0", byte 1 "01".
   */
  async prepareCanRepeatRateScrollCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.rateScrollProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.rateScrollProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, data.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'шаг "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    const nameInput = this.activeWizardStep.locator('input[name="name"]');
    await this.fill(nameInput, data.commandName);
    await this.checkValue(nameInput, data.commandName);
    await this.clickRateScrollNext();
    this.preparationStage = 'шаг "2. Add command" со строкой "Line 1"';
    await this.checkText(this.activeStepTitle, data.step2Title);
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    const arbIdInput = this.getLineInput(columns.indexOf(data.line.arbIdColumn));
    await this.fill(arbIdInput, data.line.arbId);
    await this.checkValue(arbIdInput, data.line.arbId);
    const byte1Input = this.getLineInput(columns.indexOf(data.line.byte1Column));
    await this.fill(byte1Input, data.line.byte1);
    await this.checkValue(byte1Input, data.line.byte1);
    await this.waitForNextClickDelay();
  }

  /**
   * Закрывает визард создания CAN-команды без сохранения, если он остался открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!(await this.activeWizardStep.count())) return;
    await this.click(this.activeWizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.commandWizard, 'detached');
  }

  /**
   * Cleanup: закрывает визард без сохранения и удаляет по id копию, созданную этим прогоном.
   */
  async cleanUpRateScrollCase(): Promise<void> {
    await this.closeWizardIfOpen();
    await this.deleteCaseProfile(this.rateScrollProfileId);
  }

  /**
   * Сценарий AA-900395-001: "Next" открывает шаг "3. Select repeat rate" со скроллом списка интервалов;
   * прокрутка вниз показывает скрытые плашки в исходном порядке без пропусков и дубликатов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanRepeatRateScroll({
    canRepeatRateScrollPage: page,
    expectedResult,
  }: CanRepeatRateScrollFixtures): Promise<void> {
    // Шаг 1: нажать "Next".
    await page.clickRateScrollNext();

    // Проверка 1.1: открывается шаг "3. Select repeat rate" со списком плашек.
    await page.checkText(page.activeStepTitle, data.step3Title, data.expected.step3);
    await page.checkVisibility(page.repeatRateBlocks.first(), data.expected.step3);

    // Проверка 1.2: область списка прокручивается по вертикали, часть плашек вне видимой области.
    const before = await page.readRateListState();
    await page.checkPattern(
      before.overflowY,
      data.scrollableOverflow,
      'overflow-y области списка',
      data.expected.scrollbar,
    );
    await page.checkMinimum(
      before.scrollHeight,
      before.clientHeight + 1,
      'высота содержимого списка больше видимой высоты',
      data.expected.scrollbar,
    );
    const hiddenBefore = before.names.filter((_, index) => !before.visible[index]);
    await page.checkMinimum(
      hiddenBefore.length,
      1,
      'плашки вне видимой области до прокрутки',
      data.expected.scrollbar,
    );

    // Шаг 2: прокрутить список временных интервалов вниз.
    await page.scrollRateListDown();

    // Проверка 2.1: видны плашки, которые до прокрутки были вне видимой области.
    const after = await page.readRateListState();
    const revealed = hiddenBefore.filter((name) => after.visible[after.names.indexOf(name)]);
    await page.checkDeepEqual(
      revealed,
      hiddenBefore,
      'скрытые до прокрутки плашки видны после прокрутки',
      data.expected.revealed,
    );
    await page.checkVisibility(
      hiddenBefore.map((name) => page.findRateBlock(name)),
      data.expected.revealed,
    );

    // Проверка 2.2: исходный порядок без пропусков и дубликатов.
    await page.checkDeepEqual(
      after.names,
      before.names,
      'подписи плашек после прокрутки и до неё',
      data.expected.order,
    );
    await page.checkEqual(
      new Set(after.names).size,
      after.names.length,
      'число уникальных подписей плашек',
      data.expected.order,
    );
    const firstVisible = after.visible.indexOf(true);
    const visibleRun = after.visible.slice(firstVisible);
    await page.checkEqual(
      visibleRun.every(Boolean) && firstVisible >= 0,
      true,
      'видимые после прокрутки плашки идут подряд до последней',
      expectedResult,
    );
  }
}
