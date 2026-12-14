import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_AUTO_SHARE_TOGGLE as data } from '../testdata/ecuProfileAutoShareToggle.w8.js';
import { ECU_PROFILE_BINARY_DOWNLOAD as loginData } from '../testdata/ecuProfileBinaryDownload.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.w8-1.js';

type AutoShareToggleFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAutoShareToggleFixtures.w8.js').test>[2]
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
 * Вкладка INFO собственной public-копии "AAT-REAL ECMTCM public" и контрол "Auto Share with vehicles"
 * (AA-900285-001).
 */
export class EcuProfileAutoShareTogglePage extends EcuProfileCanCommandPage {
  private caseProfileId: number | undefined;

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку видимого шага визарда публикации по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки шага.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит контрол "Auto Share with vehicles" на вкладке INFO.
   * @returns Локатор подписи переключателя.
   */
  get autoShareSwitch(): Locator {
    return this.page.locator('app-autoshare-switch app-text-switch label');
  }

  /**
   * Возвращает id собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  get profileIdOfCase(): number {
    if (this.caseProfileId === undefined) throw new Error('Копия профиля кейса не создана');
    return this.caseProfileId;
  }

  /**
   * Начинает ждать ответ стенда до действия: копирование, публикация и сохранение бывают дольше
   * тайм-аута метода.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса API.
   * @param query Ожидаемые параметры строки запроса.
   * @returns Функция, дожидающаяся ответа в отдельном шаге отчёта.
   */
  startStandResponseWait(
    method: string,
    path: string,
    query: Record<string, string> = {},
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === method &&
          url.pathname === path &&
          Object.entries(query).every(([key, value]) => url.searchParams.get(key) === value)
        );
      },
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    const description = `${path}${new URLSearchParams(query).size ? `?${new URLSearchParams(query)}` : ''}`;
    return () =>
      test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${description}]`, () => pending);
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN. Загрузка выбора портала и перезагрузка
   * приложения после "Access now" на стенде бывают дольше минуты, поэтому ожидания увеличены.
   */
  override async logIn(): Promise<void> {
    const { baseUrl, email, password } = loginData.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.slowResponseTimeoutMs });
    });
    if (!this.page.url().includes(loginData.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitForSlowElement(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${loginData.routes.onboarding}]`, async () => {
      // Транзитный "/" после "Access now" не считается выходом: ждём /wp/ без onboarding.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(loginData.routes.onboarding),
        { timeout: data.slowResponseTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" в корень DRAFT под именем кейса без открытия редактора.
   */
  async createDraftCopy(): Promise<void> {
    // Строка источника ищется прокруткой списка PUBLIC (сортировка по имени по убыванию).
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', sourceRow);
    await this.click(sourceRow.locator('.profile-name-link'));
    await this.checkUrl(this.page, /\/profile\/\d+\/info/);
    await this.waitForSlowElement(this.infoMenuButton);
    await this.click(this.infoMenuButton);
    await this.waitForSlowElement(this.getMenuItem(data.copyOption));
    await this.click(this.getMenuItem(data.copyOption));
    await this.waitForSlowElement(this.copyNameInput);
    await this.fill(this.copyNameInput, data.profileName);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startStandResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    await this.waitForSlowElement(this.infoModalContent);
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Публикует draft-копию с ECM и TCM в корень Cal ID через 3dot → "Publish" на её вкладке INFO.
   */
  async publishDraftCopy(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.profileIdOfCase}/info`);
    await this.waitForSlowElement(this.infoMenuButton);
    await this.click(this.infoMenuButton);
    await this.waitForSlowElement(this.getMenuItem(data.publishOption));
    await this.click(this.getMenuItem(data.publishOption));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.stepTitles.selectFolder,
    );
    // Дерево папок грузится отдельно; корень Cal ID выбран по умолчанию, когда рядом с ним галочка.
    await this.waitForSlowElement(
      this.publishStep.locator('app-tree .item.selected .item-state img[src*="blue-tick"]'),
    );
    await this.click(this.getPublishButton('Next'));
    await this.waitForSlowElement(
      this.publishStep.locator('app-check-box[test-id$="_include-ecm"]'),
    );
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.stepTitles.confirmPublishing,
    );
    for (const kind of ['ecm', 'tcm'])
      await this.checkCheckbox(
        this.publishStep.locator(`app-check-box[test-id$="_include-${kind}"] input`),
      );
    const path = `${data.api.profile}${this.profileIdOfCase}${data.api.publish}`;
    const published = this.startStandResponseWait('POST', path);
    await this.click(this.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии принята стендом');
  }

  /**
   * Открывает вкладку INFO копии кейса в папке Cal ID на вкладке PUBLIC.
   */
  async openCaseProfileInfo(): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.profileIdOfCase}/info`);
    await this.waitForSlowElement(
      this.page
        .locator('app-breadcrumbs .breadcrumb-item-last')
        .filter({ hasText: formatExactText(data.profileName) }),
    );
    await this.waitForSlowElement(this.autoShareSwitch);
  }

  /**
   * Нажимает контрол "Auto Share with vehicles" и дожидается принятого стендом PUT /Generic.
   * @param isGeneric Новое значение автошары в запросе.
   */
  async clickAutoShareSwitch(isGeneric: boolean): Promise<void> {
    const path = `${data.api.profile}${this.profileIdOfCase}${data.api.generic}`;
    const saved = this.startStandResponseWait('PUT', path, { isGeneric: String(isGeneric) });
    await this.click(this.autoShareSwitch);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'изменение Auto Share принято стендом');
  }

  /**
   * Приводит автошару копии в состояние "NO" по подписи контрола на вкладке INFO.
   */
  async ensureAutoShareOff(): Promise<void> {
    // Подпись контрола появляется после загрузки профиля: ждём одно из двух состояний.
    const anyState = new RegExp(`${data.autoShareYes.source}|${data.autoShareNo.source}`, 'i');
    await this.checkText(this.autoShareSwitch, anyState);
    const label = (await this.autoShareSwitch.textContent()) ?? '';
    if (data.autoShareYes.test(label)) await this.clickAutoShareSwitch(false);
    await this.checkText(this.autoShareSwitch, data.autoShareNo);
  }

  /**
   * Выполняет Preconditions: вход техником A, собственная public-копия "AAT-REAL ECMTCM public"
   * с ECM и TCM, автошара "NO" и стартовая страница — вкладка INFO копии.
   */
  async prepareAutoShareToggleCase(): Promise<void> {
    await this.logIn();
    await this.createDraftCopy();
    await this.publishDraftCopy();
    await this.openCaseProfileInfo();
    await this.ensureAutoShareOff();
  }

  /**
   * Cleanup: удаляет копию, созданную этим прогоном, по её id через вкладку INFO (PUBLIC или DRAFT).
   */
  async deleteRunCopies(): Promise<void> {
    if (this.page.isClosed() || this.caseProfileId === undefined) return;
    await this.deleteOwnProfileById(this.caseProfileId);
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900285-001: нажатие "NO" включает автошару ("YES"), нажатие "YES" выключает ("NO").
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkAutoShareToggle({
    autoShareTogglePage: page,
    expectedResult,
  }: AutoShareToggleFixtures): Promise<void> {
    // Шаг 1: нажать "NO" в контроле "Auto Share with vehicles".
    await page.clickAutoShareSwitch(true);

    // Проверка 1.1: состояние контрола изменяется на "YES" (на стенде — "ON", решение заказчика 07.12.2026).
    await page.checkText(page.autoShareSwitch, data.autoShareYes, data.expected.turnedOn);

    // Шаг 2: нажать "YES" в контроле "Auto Share with vehicles".
    await page.clickAutoShareSwitch(false);

    // Проверка 2.1: состояние контрола изменяется на "NO" (на стенде — "OFF").
    await page.checkText(page.autoShareSwitch, data.autoShareNo, expectedResult);
  }
}
