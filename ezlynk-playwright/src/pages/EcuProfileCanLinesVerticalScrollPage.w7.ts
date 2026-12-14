import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_LINES_VERTICAL_SCROLL as data } from '../testdata/ecuProfileCanLinesVerticalScroll.w7.js';
import { EcuProfileCanEmptyPlaceholderPage } from './EcuProfileCanEmptyPlaceholderPage.w7.js';

type CanLinesVerticalScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanLinesVerticalScrollFixtures.w7.js').test>[2]
>[0];

/** Снимок области строк шага "2. Add command". */
type LinesSnapshot = {
  /** Номера всех строк ("Line N") в порядке DOM. */
  rendered: string[];
  /** Номера строк, пересекающихся с видимой областью контейнера, по порядку. */
  visible: string[];
  /** Положение прокрутки контейнера. */
  scrollTop: number;
  /** Максимально возможное положение прокрутки. */
  maxScrollTop: number;
  /** Значение overflow-y контейнера. */
  overflowY: string;
};

/**
 * Читает в браузере снимок области строк: все строки, строки в видимой области и положение прокрутки.
 * @param area Прокручиваемый контейнер строк.
 * @returns Снимок области строк.
 */
function readLinesSnapshotInBrowser(area: Element): LinesSnapshot {
  const box = area.getBoundingClientRect();
  const rendered: string[] = [];
  const visible: string[] = [];
  for (const line of area.querySelectorAll<HTMLElement>('.line:not(.header-line)')) {
    const name = (line.querySelector<HTMLElement>('.line-number-cell')?.innerText ?? '').trim();
    rendered.push(name);
    const rect = line.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > box.top + 1 && rect.top < box.bottom - 1)
      visible.push(name);
  }
  return {
    rendered,
    visible,
    scrollTop: Math.round(area.scrollTop),
    maxScrollTop: area.scrollHeight - area.clientHeight,
    overflowY: getComputedStyle(area).overflowY,
  };
}

/**
 * Ждёт в браузере, пока положение прокрутки контейнера не перестанет меняться пять кадров подряд.
 * @param area Прокручиваемый контейнер строк.
 * @returns Promise, который завершается после остановки прокрутки.
 */
async function waitForScrollStopInBrowser(area: Element): Promise<void> {
  let last = -1;
  let stableFrames = 0;
  while (stableFrames < 5) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (area.scrollTop === last) stableFrames++;
    else {
      stableFrames = 0;
      last = area.scrollTop;
    }
  }
}

/**
 * Ждёт в браузере, пока контейнер не дойдёт до края прокрутки (верх или низ).
 * @param area Прокручиваемый контейнер строк.
 * @param options Край прокрутки и тайм-аут ожидания.
 * @param options.toTop Ждать верхнего края (иначе нижнего).
 * @param options.timeoutMs Тайм-аут ожидания, мс.
 * @returns Promise, который завершается на краю прокрутки.
 */
async function waitForScrollEdgeInBrowser(
  area: Element,
  { toTop, timeoutMs }: { toTop: boolean; timeoutMs: number },
): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (Math.abs(area.scrollTop - (toTop ? 0 : area.scrollHeight - area.clientHeight)) > 1) {
    if (performance.now() > deadline) throw new Error('Прокрутка не дошла до края области строк');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

/**
 * Вертикальный скролл строк визарда CAN-команды (AA-900391-001): собственная публичная копия "AA-900391 CAN"
 * без CAN-команд, визард "+ Add command" на шаге "2. Add command" со строками до "Line 20".
 * Исходный профиль ищется прокруткой своей папки (scrollToListRow), id копии — из ответа стенда на "Create",
 * уборка удаляет только эту копию по id через UI (deleteOwnProfileById).
 */
export class EcuProfileCanLinesVerticalScrollPage extends EcuProfileCanEmptyPlaceholderPage {
  /** Снимок области строк до прокрутки (стартовое положение Preconditions). */
  linesBeforeScroll: LinesSnapshot | undefined;

  /** Время последнего клика "+ Add line" (performance.now() в браузере). */
  private addLineClickAt = 0;

  /** Время последнего клика кнопки шага визарда CAN-команды (performance.now() в браузере). */
  private wizardClickAt = 0;

  /**
   * Находит визард создания CAN-команды.
   * @returns Локатор компонента визарда.
   */
  get commandWizard(): Locator {
    return this.page.locator('app-add-command-modal');
  }

  /**
   * Находит видимый шаг визарда CAN-команды.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда CAN-команды.
   * @returns Локатор заголовка шага.
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Нажимает кнопку шага визарда CAN-команды, выдержав задержку app-button после предыдущего клика.
   * @param text Текст кнопки ("Next").
   */
  async clickWizardButton(text: string): Promise<void> {
    const since = this.wizardClickAt;
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, delay }) => performance.now() - start >= delay, {
        start: since,
        delay: data.buttonClickDelayMs,
      });
    });
    await this.click(
      this.activeWizardStep
        .locator('app-button')
        .filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) }),
    );
    this.wizardClickAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Закрывает визард создания CAN-команды без сохранения (кнопка X), если он открыт.
   */
  async closeWizardIfOpen(): Promise<void> {
    if (!(await this.activeWizardStep.count())) return;
    await this.click(this.activeWizardStep.locator('app-modal-close-button'));
    await this.waitFor(this.commandWizard, 'detached');
  }

  /**
   * Находит прокручиваемую область строк шага "2. Add command".
   * @returns Локатор контейнера строк.
   */
  get linesScrollArea(): Locator {
    return this.activeWizardStep.locator(
      'app-edit-command-lines .scrollbar-command-lines > .scrollbar',
    );
  }

  /**
   * Находит строки данных шага "2. Add command" (без строки заголовков столбцов).
   * @returns Локатор строк.
   */
  get wizardLines(): Locator {
    return this.activeWizardStep.locator('app-edit-command-lines .line:not(.header-line)');
  }

  /**
   * Находит кнопку "+ Add line" шага "2. Add command".
   * @returns Локатор кнопки.
   */
  get addLineButton(): Locator {
    return this.activeWizardStep
      .locator('app-edit-command-lines .button-container app-button-icon')
      .filter({ hasText: data.addLineText });
  }

  /**
   * Находит строку шага "2. Add command" по названию "Line N".
   * @param name Название строки.
   * @returns Локатор строки.
   */
  findWizardLine(name: string): Locator {
    return this.wizardLines.filter({
      has: this.page.locator('.line-number-cell', { hasText: new RegExp(`^\\s*${name}\\s*$`) }),
    });
  }

  /**
   * Копирует исходный профиль с его вкладки INFO под именем кейса: 3dot → "Copy" → имя → снять
   * "Open in editor" → "Create" → "OK" в "PROFILE CREATED".
   * @param sourceId Id исходного профиля "AAT-REAL ECMTCM public".
   */
  async copySourceForEmptyTab(sourceId: number): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startCaseResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.createButton));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.emptyProfileId = ((await response.json()) as { id: number }).id;
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает визард "+ Add command", вводит NAME на шаге "1. Add command" и переходит кнопкой "Next"
   * на шаг "2. Add command".
   */
  async openWizardLinesStep(): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.commandName);
    await this.clickWizardButton(data.nextButton);
    await this.checkText(this.activeStepTitle, data.step2Title);
    await this.waitFor(this.findWizardLine('Line 1'));
  }

  /**
   * Нажимает "+ Add line", пока в области не будет строк до "Line N" включительно; после каждого клика
   * ждёт новую строку и задержку app-button (более частые клики стенд игнорирует).
   * @param count Номер последней строки N.
   */
  async addLinesUntil(count: number): Promise<void> {
    for (let index = await this.wizardLines.count(); index < count; index++) {
      const since = this.addLineClickAt;
      await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
        await this.page.waitForFunction(({ start, delay }) => performance.now() - start >= delay, {
          start: since,
          delay: data.buttonClickDelayMs,
        });
      });
      await this.click(this.addLineButton);
      this.addLineClickAt = await this.page.evaluate(() => performance.now());
      await this.waitFor(this.findWizardLine(`Line ${index + 1}`));
    }
    await this.checkElementCount(this.wizardLines, count);
  }

  /**
   * Читает снимок области строк: номера строк, видимые строки и положение прокрутки.
   * @returns Снимок области строк.
   */
  async readLinesSnapshot(): Promise<LinesSnapshot> {
    return this.performAction(`Прочитать строки области [локатор=${this.linesScrollArea}]`, () =>
      this.linesScrollArea.evaluate(readLinesSnapshotInBrowser),
    );
  }

  /**
   * Прокручивает область строк колесом мыши до упора вверх или вниз и ждёт остановки прокрутки.
   * @param direction Направление прокрутки.
   * @returns Снимок области строк после прокрутки.
   */
  async scrollLinesToEdge(direction: 'up' | 'down'): Promise<LinesSnapshot> {
    await this.hover(this.linesScrollArea);
    await test.step(`Прокрутить область строк колесом мыши [направление=${direction}]`, async () => {
      const delta = direction === 'up' ? -data.wheelStepPx : data.wheelStepPx;
      await this.page.mouse.wheel(0, delta);
      await this.linesScrollArea.evaluate(waitForScrollEdgeInBrowser, {
        toTop: direction === 'up',
        timeoutMs: data.scrollWaitMs,
      });
      await this.linesScrollArea.evaluate(waitForScrollStopInBrowser);
    });
    return this.readLinesSnapshot();
  }

  /**
   * Выполняет Preconditions: вход техником A, публичная копия "AA-900391 CAN" без CAN-команд, вкладка
   * "CAN COMMANDS (0)", визард на шаге "2. Add command" со строками до "Line 20" и вертикальным скроллом.
   * Стенд после каждого "+ Add line" прокручивает область к новой строке, поэтому в конце подготовки
   * область возвращается в исходное положение (к "Line 1").
   */
  async prepareCanLinesVerticalScrollCase(): Promise<void> {
    await this.logIn();
    const sourceId = await this.findSourceProfileId();
    await this.copySourceForEmptyTab(sourceId);
    await this.publishEmptyProfile();
    await this.openRoute(this.emptyProfileInfoRoute);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.openEmptyProfileCanTab();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    // Копия должна быть без CAN-команд: перенесённые из источника команды удаляются.
    while ((await this.canCommandRows.count()) > 0) {
      await this.removeCommandRow(this.canCommandRows.first());
    }
    await this.checkText(this.activeProfileTab, data.emptyCanTabText);
    await this.openWizardLinesStep();
    await this.addLinesUntil(data.lineCount);
    const initial = await this.scrollLinesToEdge('up');
    // В области строк отображается вертикальный скролл: содержимое выше области и overflow-y auto/scroll.
    await this.checkPattern(initial.overflowY, /^(auto|scroll)$/, 'overflow-y области строк');
    await this.checkMinimum(initial.maxScrollTop, 1, 'запас прокрутки области строк');
    await this.checkEqual(initial.scrollTop, 0, 'область строк в исходном положении');
    this.linesBeforeScroll = initial;
  }

  /**
   * Cleanup: закрывает визард создания CAN-команды без сохранения (кнопка X).
   */
  async closeLinesWizard(): Promise<void> {
    if (!(await this.commandWizard.count())) return;
    await this.closeWizardIfOpen();
  }

  /**
   * Сценарий AA-900391-001: прокрутка области строк вниз открывает строки, скрытые до прокрутки, а нумерация
   * остаётся "Line 1" … "Line 20" без пропусков и дубликатов.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLinesVerticalScroll({
    canLinesVerticalScrollPage: page,
    expectedResult,
  }: CanLinesVerticalScrollFixtures): Promise<void> {
    const before = page.linesBeforeScroll;
    if (!before)
      throw new Error('Preconditions не выполнены: нет снимка области строк до прокрутки');

    // Шаг 1: прокрутить область строк вниз.
    const after = await page.scrollLinesToEdge('down');

    // Проверка 1.1: видны строки, которые до прокрутки находились за пределами видимой области.
    const revealed = after.visible.filter((name) => !before.visible.includes(name));
    await page.checkMinimum(
      revealed.length,
      1,
      'строки, появившиеся в области после прокрутки',
      data.expected.hiddenLinesShown,
    );
    await page.checkContains(
      after.visible,
      `Line ${data.lineCount}`,
      'видимые строки после прокрутки',
      data.expected.hiddenLinesShown,
    );

    // Проверка 1.2: нумерация "Line 1" … "Line 20" по порядку, видимый диапазон — непрерывный отрезок.
    await page.checkDeepEqual(
      after.rendered,
      data.lineNames,
      'нумерация строк после прокрутки',
      data.expected.numberingKept,
    );
    const firstVisible = data.lineNames.indexOf(after.visible[0] ?? '');
    await page.checkDeepEqual(
      after.visible,
      data.lineNames.slice(firstVisible, firstVisible + after.visible.length),
      'видимый диапазон строк после прокрутки',
      expectedResult,
    );
  }
}
