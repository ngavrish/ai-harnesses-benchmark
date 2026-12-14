import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_ADD_USES_NEGATIVE as data } from '../testdata/ecuProfileAddUsesNegative.js';
import { EcuProfileAddUsesModalPage, type AddUsesShareData } from './EcuProfileAddUsesModalPage.js';
import { formatExactText } from './EcuProfileReplacePage.js';

type AddUsesNegativeFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddUsesNegativeFixtures.js').test>[2]
>[0];

/**
 * Окно "Add uses" на плашке техника B вкладки "TECH-TO-TECH SHARING" собственной public-копии
 * техника A (кейс AA-900360-001). Preconditions: копия с рейт-тегом "Rate X", шара технику B
 * с Y = 3 uses, окно "Add uses" открыто. Cleanup кейса — "Add uses" −2; затем шара, копия
 * и исходный остаток uses техника B по "Rate X".
 */
export class EcuProfileAddUsesNegativePage extends EcuProfileAddUsesModalPage {
  /** Остаток Y на плашке техника B в Preconditions. */
  private initialUsesLeft: number | undefined;
  /** Время последнего нажатия "Submit" в браузере (performance.now()). */
  private submittedAt: number | undefined;
  /** Сумма uses, принятых стендом в окне кейса; Cleanup кейса её отменяет. */
  private acceptedUses = 0;

  /**
   * Данные подготовки кейса AA-900360-001.
   * @returns Копия с рейт-тегом "Rate X" и 3 uses шары.
   */
  protected override get caseData(): AddUsesShareData {
    return data.share;
  }

  /**
   * Находит остаток uses на плашке техника B.
   * @returns Локатор текста "N uses left".
   */
  get techBUsesLeft(): Locator {
    return this.techBPlate.locator('.uses-left');
  }

  /**
   * Находит подвал окна "Add uses".
   * @returns Локатор подвала с кнопками.
   */
  get addUsesFooter(): Locator {
    return this.addUsesModal.locator('app-modal-footer');
  }

  /**
   * Находит текст ошибки в подвале окна "Add uses".
   * @returns Локатор ошибки.
   */
  get addUsesError(): Locator {
    return this.addUsesFooter.locator('app-modal-footer-error');
  }

  /**
   * Находит кнопку "Submit", стоящую в подвале сразу за текстом ошибки.
   * @returns Локатор соседней кнопки.
   */
  get submitNextToError(): Locator {
    return this.addUsesError
      .locator('xpath=following-sibling::app-button[1]')
      .filter({ hasText: formatExactText(this.caseData.texts.submit) });
  }

  /**
   * Возвращает остаток Y, записанный в Preconditions.
   * @returns Исходный остаток uses техника B.
   */
  get usesLeftAtStart(): number {
    if (this.initialUsesLeft === undefined) throw new Error('Остаток uses не записан');
    return this.initialUsesLeft;
  }

  /**
   * Читает остаток uses с плашки техника B.
   * @returns Число из текста "N uses left".
   */
  async readTechBUsesLeft(): Promise<number> {
    return test.step(`Прочитать остаток uses плашки [техник=${this.caseData.techBName}]`, async () => {
      const text = await this.techBUsesLeft.innerText();
      const match = /^\s*(\d+) uses left\s*$/.exec(text);
      if (!match) throw new Error(`Неожиданный текст плашки: ${text}`);
      return Number(match[1]);
    });
  }

  /**
   * Читает вычисленный цвет текста ошибки окна "Add uses".
   * @returns Значение CSS color.
   */
  async readErrorColor(): Promise<string> {
    return test.step(`Прочитать цвет текста ошибки [локатор=${this.addUsesError}]`, () =>
      this.addUsesError.evaluate((element) => getComputedStyle(element).color));
  }

  /** Открывает окно "Add uses" ссылкой на плашке техника B. */
  async openAddUsesModal(): Promise<void> {
    await this.hover(this.techBPlate);
    await this.click(this.addUsesLink);
    await this.waitFor(this.usesToAddInput);
    this.submittedAt = undefined;
  }

  /** Дожидается задержки app-button после прошлого "Submit" этого окна (иначе клик теряется). */
  async waitForSubmitDelay(): Promise<void> {
    const since = this.submittedAt;
    if (since === undefined) return;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, () =>
      this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: since,
        ms: data.buttonClickDelayMs,
      }));
  }

  /** Нажимает "Submit" окна "Add uses", выдержав задержку кнопки после прошлого нажатия. */
  async clickSubmit(): Promise<void> {
    await this.waitForSubmitDelay();
    await this.click(this.submitButton);
    this.submittedAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает "Submit" с допустимым значением и дожидается ответа стенда на изменение uses.
   * @param uses Значение поля "Uses to add".
   */
  async submitAcceptedUses(uses: number): Promise<void> {
    const changed = this.trackResponse('POST', (path) => path === this.caseData.api.changeUses);
    await this.clickSubmit();
    const response = await test.step(`Дождаться изменения uses [uses=${uses}]`, () => changed);
    if (response.ok()) this.acceptedUses += uses;
    await this.checkEqual(response.ok(), true, 'изменение uses принято стендом');
  }

  /**
   * Выполняет Preconditions: вход техником A, своя public-копия с "Rate X", шара технику B
   * с Y = 3 uses, вкладка "TECH-TO-TECH SHARING" копии и открытое окно "Add uses".
   */
  async prepareAddUsesNegativeCase(): Promise<void> {
    await this.prepareAddUsesModalCase();
    this.initialUsesLeft = await this.readTechBUsesLeft();
    await this.checkMinimum(this.initialUsesLeft, 1, 'исходный остаток uses Y положительный');
    await this.openAddUsesModal();
  }

  /**
   * Cleanup кейса: "Add uses" на плашке того же техника → −2 (сумма принятых uses) → "Submit".
   */
  async restoreAcceptedUses(): Promise<void> {
    if (this.acceptedUses === 0) return;
    await this.closeAddUsesModal();
    await this.openOwnSharingTab();
    await this.openAddUsesModal();
    const uses = -this.acceptedUses;
    await this.fill(this.usesToAddInput, String(uses));
    await this.submitAcceptedUses(uses);
    await this.waitFor(this.addUsesModal, 'detached');
  }

  /** Выполняет Cleanup: исходный остаток uses шары, затем шара, копия и uses техника B. */
  async cleanUpAddUsesNegativeCase(): Promise<void> {
    if (this.page.isClosed()) return;
    await cleanUpAll([() => this.restoreAcceptedUses(), () => this.cleanUpAddUsesModalCase()]);
  }

  /**
   * Сценарий AA-900360-001: "Add uses" отклоняет отрицательный итог и добавляет 2 uses.
   * @param fixtures Открытое окно "Add uses" и текст пункта 4.2.
   */
  static async checkAddUsesNegativeTotal({
    addUsesNegativePage: page,
    expectedResult,
  }: AddUsesNegativeFixtures): Promise<void> {
    const { expected, share } = data;
    const usesLeft = page.usesLeftAtStart;
    const negativeUses = -(usesLeft + 1);

    // Шаг 1: −(Y + 1) в поле "Uses to add".
    await page.fill(page.usesToAddInput, String(negativeUses));
    await page.checkValue(page.usesToAddInput, String(negativeUses));

    // 1.1: рядом с "Submit" красный текст "Share status available uses cannot be less than 0".
    await page.checkVisibility(page.addUsesError, expected.error);
    await page.checkText(page.addUsesError, formatExactText(data.errorText), expected.error);
    await page.checkElementCount(page.submitNextToError, 1, expected.error);
    await page.checkEqual(
      await page.readErrorColor(),
      data.errorColor,
      'цвет текста ошибки красный',
      expected.error,
    );

    // 1.2: "Total uses" показывает отрицательное вычисленное значение Y − (Y + 1).
    await page.checkText(
      page.getModalAmount(share.texts.totalUses),
      formatExactText(String(usesLeft + negativeUses)),
      expected.negativeTotal,
    );

    // Шаг 2: "Submit".
    const changeFilter = { method: 'POST', pathname: share.api.changeUses } as const;
    page.trackRequests(page.page, changeFilter);
    await page.clickSubmit();
    await page.waitForSubmitDelay();

    // 2.1: окно остаётся открытым, остаток uses не меняется.
    await page.checkVisibility(page.addUsesModal, expected.rejected);
    await page.checkText(
      page.getModalAmount(share.texts.usesLeft),
      formatExactText(String(usesLeft)),
      expected.rejected,
    );
    await page.checkText(page.techBUsesLeft, data.buildUsesLeftText(usesLeft), expected.rejected);
    await page.checkRequestCount(page.page, changeFilter, 0, expected.rejected);

    // Шаг 3: 2 в поле "Uses to add".
    await page.fill(page.usesToAddInput, String(data.usesToAdd));
    await page.checkValue(page.usesToAddInput, String(data.usesToAdd));

    // 3.1: "Total uses" = Y + 2, текст ошибки исчезает.
    await page.checkText(
      page.getModalAmount(share.texts.totalUses),
      formatExactText(String(usesLeft + data.usesToAdd)),
      expected.validTotal,
    );
    await page.checkElementCount(page.addUsesError, 0, expected.validTotal);

    // Шаг 4: "Submit".
    await page.submitAcceptedUses(data.usesToAdd);

    // 4.1: окно закрывается.
    await page.checkElementCount(page.addUsesModal, 0, expected.closed);

    // 4.2: на плашке техника "Y + 2 uses left".
    await page.checkText(
      page.techBUsesLeft,
      data.buildUsesLeftText(usesLeft + data.usesToAdd),
      expectedResult,
    );
  }
}
