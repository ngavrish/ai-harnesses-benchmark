import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import { ECU_PROFILE_SHARE_USES as data } from '../testdata/ecuProfileShareUses.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type ShareUsesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileShareUsesFixtures.w5.js').test>[2]
>[0];

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Собирает значения полей uses (имя содержит "uses" или равно "count") из тела запроса на любой глубине.
 * @param value Тело запроса или его часть.
 * @returns Найденные значения uses.
 */
function collectUses(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(collectUses);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]) =>
    /uses|^count$/i.test(key) && typeof item === 'number' ? [item] : collectUses(item),
  );
}

/**
 * Описывает структуру тела запроса без строковых значений (адресов) для сообщения проверки.
 * @param value Тело запроса.
 * @returns JSON со скрытыми строками.
 */
function formatBodyShape(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (typeof item === 'string' ? '*' : item));
}

/**
 * Вкладка "SHARED BY ME" страницы "Sharing To Techs" техника A и визард "NEW SHARE",
 * открытый кнопкой "New share"; Cleanup — "Delete shares" в записи техника B, созданной прогоном.
 * Все данные читаются с экрана и из ответов стенда на действия в UI.
 */
export class EcuProfileShareUsesPage extends EcuProfileBinaryDownloadPage {
  /** Email техника B, подготовленного в отдельной сессии браузера. */
  recipientEmail = '';
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private loggedIn = false;
  /** Признак шары технику B, созданной этим прогоном; Cleanup удаляет её через "Delete shares". */
  private sharesCreated = false;

  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: data.newShareButtonText });
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка "NEW SHARE".
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активный шаг в цепочке шагов визарда.
   * @returns Локатор названия текущего шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Next\s*$/ });
  }

  /**
   * Находит кнопку "Share" шага "4. ADD USES".
   * @returns Локатор кнопки "Share".
   */
  get shareButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Share\s*$/ });
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${shareData.emailPlaceholder}"]`);
  }

  /**
   * Находит строку Cal ID шага "2. CHOOSE CAL ID" по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', { hasText: buildExactText(calId) }),
    });
  }

  /**
   * Находит строку профиля в дереве шага "3. SELECT PROFILES".
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfile(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`,
    );
  }

  /**
   * Находит чекбокс строки дерева шага "3. SELECT PROFILES".
   * @param row Строка профиля.
   * @returns Локатор метки чекбокса.
   */
  getTreeCheckbox(row: Locator): Locator {
    return row.locator('app-check-box label').first();
  }

  /**
   * Находит поле "Add uses:" шага "4. ADD USES" (один выбранный профиль — одна строка рейт-тега).
   * @returns Локатор поля ввода.
   */
  get usesInput(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Находит строку техника B на вкладке "SHARED BY ME" по тексту ячейки Email.
   * @returns Локатор строки таблицы.
   */
  get recipientShareRow(): Locator {
    const email = this.recipientEmail;
    // Видимый Email может быть обрезан многоточием; полный адрес — в тексте или в атрибуте title.
    const byTitle = this.page.locator(
      `.technician-email[title="${email}" i], .technician-email [title="${email}" i]`,
    );
    const byText = this.page.locator('.technician-email', {
      hasText: new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    });
    return this.page.locator('app-table-body-row').filter({ has: byTitle.or(byText) });
  }

  /**
   * Находит окно подтверждения "DELETE SHARES".
   * @returns Локатор окна подтверждения.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Ставит ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param pathname Путь запроса (без учёта регистра); при prefix — начало пути.
   * @param prefix Сравнивать только начало пути.
   * @returns Ожидание ответа.
   */
  startApiWait(method: string, pathname: string, prefix = false): Promise<Response> {
    const expected = pathname.toLowerCase();
    const pending = this.page.waitForResponse(
      (response) => {
        const actual = new URL(response.url()).pathname.toLowerCase();
        return (
          response.request().method() === method &&
          (prefix ? actual.startsWith(expected) : actual === expected) &&
          response.ok()
        );
      },
      { timeout: shareData.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Нажимает "Next" и дожидается ответа стенда, который загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param pathname Путь запроса следующего шага.
   * @returns Ответ стенда.
   */
  async submitNextStep(method: string, pathname: string): Promise<Response> {
    const loaded = this.startApiWait(method, pathname);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.nextButton);
    return test.step(`Дождаться ответа шага визарда [путь=${pathname}]`, () => loaded);
  }

  /**
   * Вводит Email в поле "Enter technician email" и дожидается запроса autocomplete.
   * @param value Вводимое значение.
   */
  async fillTechnicianEmail(value: string): Promise<void> {
    const suggested = this.startApiWait('GET', shareData.api.technicianEmails);
    await this.fill(this.technicianEmailInput, value, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${shareData.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Прокручивает список визарда до строки.
   * @param row Строка списка.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await this.performAction(
      `Прокрутить список до строки [локатор=${row}]`,
      () => row.scrollIntoViewIfNeeded(),
      true,
    );
  }

  /**
   * Открывает вкладку "SHARED BY ME" и дожидается списка шар и ухода глобального спиннера.
   */
  async openSharedByMe(): Promise<void> {
    const listed = this.startApiWait('GET', shareData.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    await test.step(`Дождаться списка шар [путь=${shareData.api.sharedByMe}]`, () => listed);
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Preconditions на стороне техника A: вход и стартовая вкладка "SHARED BY ME".
   * Техник B создаётся заново в каждом прогоне, поэтому шар ему ещё нет.
   * @param recipientEmail Email подготовленного техника B.
   */
  async prepareSharedByMe(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    await this.openSharedByMe();
  }

  /**
   * Cleanup: "Delete shares" в записи техника B, созданной прогоном, и "Delete" в окне "DELETE SHARES".
   */
  async cleanUpShares(): Promise<void> {
    if (!this.loggedIn || !this.sharesCreated || !this.recipientEmail) return;
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    await this.openSharedByMe();
    await this.hover(this.recipientShareRow);
    await this.click(this.recipientShareRow.locator('.delete-shares-link'));
    await this.waitFor(this.confirmModal);
    const deleted = this.startApiWait('DELETE', shareData.api.sharingPrefix, true);
    await this.click(
      this.confirmModal.locator('app-button').filter({ hasText: buildExactText('Delete') }),
    );
    await test.step(`Дождаться удаления шар [путь=${shareData.api.sharingPrefix}]`, () => deleted);
    await this.waitFor(this.recipientShareRow, 'detached');
    this.sharesCreated = false;
  }

  /**
   * Шаги 2–4: Email техника B, "Next", Cal ID и профиль кейса, переход на шаг "4. ADD USES".
   */
  async selectShareItems(): Promise<void> {
    // Шаг 2: Email техника B.
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));

    // Шаг 3: "Next".
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    // Шаг 4: Cal ID и профиль; "Next" ведёт на шаг "4. ADD USES" с полем uses.
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    const profile = this.getTreeProfile(data.profileName);
    await this.scrollToRow(profile);
    await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
    await this.submitNextStep('POST', shareData.api.uses);
  }

  /**
   * Шаг 6: нажимает "Share" и дожидается успешного ответа создания шары.
   * @returns Ответ создания шары.
   */
  async submitShareWithUses(): Promise<Response> {
    const shared = this.startApiWait('POST', shareData.api.share);
    await this.click(this.shareButton);
    const response = await test.step(`Дождаться создания шары [путь=${shareData.api.share}]`, () =>
      shared);
    this.sharesCreated = true;
    return response;
  }

  /**
   * Сценарий AA-900854-001: "New share" на вкладке "SHARED BY ME", шара профиля технику B
   * с uses 5 и запись техника B в "SHARED BY ME" сразу после "Share".
   * @param fixtures Вкладка "SHARED BY ME" техника A и текст пункта 6.1.
   */
  static async checkShareWithUsesListed({
    shareUsesPage: page,
    expectedResult,
  }: ShareUsesFixtures): Promise<void> {
    const { expected } = data;
    // Шаг 1: "New share".
    await page.waitFor(page.globalSpinner, 'hidden');
    await page.click(page.newShareButton);
    await page.checkText(page.wizardTitle, buildExactText(shareData.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(shareData.stepTitles.technician),
      expected.wizard,
    );

    // Шаги 2–4.
    await page.selectShareItems();

    // Шаг 5: uses 5.
    await page.fill(page.usesInput, String(data.uses));

    // Шаг 6: "Share" на шаге "4. ADD USES".
    await page.checkText(page.activeBreadcrumb, buildExactText(shareData.stepTitles.uses));
    const response = await page.submitShareWithUses();
    const body: unknown = response.request().postDataJSON();
    await page.checkContains(
      collectUses(body),
      data.uses,
      `uses в запросе создания шары ${formatBodyShape(body)}`,
      expected.shareCreated,
    );
    await page.checkElementCount(page.wizard, 0, expected.shareCreated);
    await page.checkVisibility(page.recipientShareRow, expected.shareCreated);
    await page.checkTextContains(page.recipientShareRow, data.sharedCalIdsText, expectedResult);
  }
}
