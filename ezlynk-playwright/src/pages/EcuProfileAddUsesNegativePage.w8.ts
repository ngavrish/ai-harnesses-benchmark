import { expect, test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import {
  ECU_PROFILE_ADD_USES_NEGATIVE as data,
  type AddUsesShareData,
} from '../testdata/ecuProfileAddUsesNegative.w8.js';
import { WebPageObject } from './WebPageObject.w8-1.js';

type AddUsesNegativeFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddUsesNegativeFixtures.w8.js').test>[2]
>[0];

/** Вкладка раздела ECU Profiles. */
type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Проверяет, что адрес — страница портала после выбора режима.
 * @param url Текущий адрес страницы.
 * @returns true для /wp/ без onboarding.
 */
function isPortalUrl(url: URL): boolean {
  return url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding);
}

/**
 * Окно "Add uses" на плашке техника B вкладки "TECH-TO-TECH SHARING" собственной public-копии
 * техника A (кейс AA-900360-001). Preconditions через UI: копия "AAT-REAL ECMTCM public" (Copy →
 * Publish), рейт-тег "Rate X", шара технику B с 3 uses, окно "Add uses" открыто. Cleanup через UI:
 * "Add uses" −2 (пункт Cleanup кейса), возврат 3 uses шары, "Unshare" и удаление копии по id.
 */
export class EcuProfileAddUsesNegativePage extends WebPageObject {
  /** Остаток Y на плашке техника B в Preconditions. */
  private initialUsesLeft: number | undefined;
  /** Время последнего нажатия "Submit" в браузере (performance.now()). */
  private submittedAt: number | undefined;
  /** Сумма uses, принятых стендом в окне кейса; Cleanup кейса её отменяет. */
  private acceptedUses = 0;
  /** Uses, выданные технику B шарой этого прогона; Cleanup их возвращает. */
  private sharedUsesGranted = 0;
  /** Идентификатор собственной копии этого прогона. */
  private ownProfileId: number | undefined;
  /** Техник A вошёл: Cleanup имеет смысл. */
  private ownerLoggedIn = false;
  /** Шара технику B создана: Cleanup снимает её. */
  private shared = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Данные подготовки кейса AA-900360-001.
   * @returns Копия с рейт-тегом "Rate X" и 3 uses шары.
   */
  get caseData(): AddUsesShareData {
    return data.share;
  }

  /**
   * Возвращает идентификатор собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.ownProfileId === undefined) throw new Error('Копия кейса не создана');
    return this.ownProfileId;
  }

  /**
   * Находит кнопку 3dot на странице профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит последнюю хлебную крошку страницы.
   * @returns Локатор крошки.
   */
  get breadcrumbLast(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит поле имени окна копирования профиля.
   * @returns Локатор поля "ECU Profile name".
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит видимый шаг открытого визарда.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит поле "Rate" вкладки INFO.
   * @returns Локатор пары "подпись — содержимое" поля.
   */
  get rateField(): Locator {
    return this.page
      .locator('app-pair')
      .filter({
        has: this.page.locator('app-pair-key', { hasText: formatExactText(data.texts.rateKey) }),
      })
      .first();
  }

  /**
   * Находит плашку текущего рейт-тега поля "Rate" (без пунктов дропдауна).
   * @returns Локатор названия рейт-тега.
   */
  get currentRateTag(): Locator {
    return this.rateField.locator(
      'app-ecu-profile-rate-picker > div.rate-label app-rate-label-name',
    );
  }

  /**
   * Находит открытый дропдаун рейт-тегов поля "Rate".
   * @returns Локатор контейнера дропдауна.
   */
  get openedRatesDropdown(): Locator {
    return this.rateField.locator('.rates-container_opened');
  }

  /**
   * Находит кнопку "Confirm" окна "Confirm CHANGING RATE".
   * @returns Локатор кнопки.
   */
  get rateConfirmButton(): Locator {
    return this.rateConfirmModal
      .locator('app-button')
      .filter({ hasText: formatExactText(data.texts.confirm) });
  }

  /**
   * Находит содержимое окна "Confirm CHANGING RATE".
   * @returns Локатор окна.
   */
  get rateConfirmModal(): Locator {
    return this.page.locator('app-rate-change-confirm .modal-adaptive-content-holder');
  }

  /**
   * Находит плашку техника B на вкладке "TECH-TO-TECH SHARING".
   * @returns Локатор плашки.
   */
  get techBPlate(): Locator {
    return this.page.locator('app-ecu-profile-sharing app-list-item.share-row').filter({
      has: this.page.locator('.company-name', {
        hasText: formatExactText(this.caseData.techBName),
      }),
    });
  }

  /**
   * Находит остаток uses на плашке техника B.
   * @returns Локатор текста "N uses left".
   */
  get techBUsesLeft(): Locator {
    return this.techBPlate.locator('.uses-left');
  }

  /**
   * Находит ссылку "Add uses" плашки техника B.
   * @returns Локатор ссылки.
   */
  get addUsesLink(): Locator {
    return this.techBPlate.locator('.add-uses .g-button-link');
  }

  /**
   * Находит ссылку "Unshare" плашки техника B.
   * @returns Локатор ссылки.
   */
  get unshareLink(): Locator {
    return this.techBPlate.locator('.unshare-button .g-button-link');
  }

  /**
   * Находит содержимое окна "Add uses" (хост окна не имеет размеров).
   * @returns Локатор окна.
   */
  get addUsesModal(): Locator {
    return this.page.locator('app-ecu-profile-add-uses-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит поле "Uses to add".
   * @returns Локатор поля ввода.
   */
  get usesToAddInput(): Locator {
    return this.addUsesModal.locator('input[name="usesToAdd"]');
  }

  /**
   * Находит кнопку "Submit" окна "Add uses".
   * @returns Локатор кнопки.
   */
  get submitButton(): Locator {
    return this.addUsesModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: formatExactText(this.caseData.texts.submit) });
  }

  /**
   * Находит кнопку закрытия окна "Add uses".
   * @returns Локатор иконки закрытия.
   */
  get addUsesCloseButton(): Locator {
    return this.addUsesModal.locator('app-modal-close-button');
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
   * Находит содержимое окна "STOP SHARING ECU PROFILE" (хост app-confirm-modal не имеет размеров).
   * @returns Локатор окна.
   */
  get stopSharingModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит содержимое визарда "NEW SHARE".
   * @returns Локатор визарда.
   */
  get shareWizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит активный шаг визарда "NEW SHARE".
   * @returns Локатор шага.
   */
  get shareStep(): Locator {
    return this.shareWizard.locator('app-modal-wizard-step:not(.hidden-step)');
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
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит тоггл рейт-тега в открытом дропдауне.
   * @param tag Название рейт-тега.
   * @returns Локатор тоггла.
   */
  getRateToggle(tag: string): Locator {
    return this.openedRatesDropdown
      .locator('.rate-item')
      .filter({ has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }) })
      .locator('app-radio');
  }

  /**
   * Находит пару окна "Add uses" по подписи.
   * @param label Подпись пары ("Uses left", "Uses to add", "Total uses").
   * @returns Локатор пары.
   */
  getModalPair(label: string): Locator {
    return this.addUsesModal.locator('app-pair').filter({
      has: this.page.locator('app-pair-key', { hasText: formatExactText(label) }),
    });
  }

  /**
   * Находит значение пары окна "Add uses".
   * @param label Подпись пары.
   * @returns Локатор значения.
   */
  getModalAmount(label: string): Locator {
    return this.getModalPair(label).locator('app-pair-content .uses-amount');
  }

  /**
   * Находит кнопку подвала визарда "NEW SHARE" по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getShareWizardButton(text: string): Locator {
    return this.shareWizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Подписывается на ответ стенда на запрос, который отправит само приложение, до действия в UI.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса, его шаблон или проверка пути.
   * @returns Ожидание ответа.
   */
  trackResponse(
    method: string,
    path: string | RegExp | ((pathname: string) => boolean),
  ): Promise<Response> {
    /**
     * Проверяет путь ответа.
     * @param pathname Путь ответа.
     * @returns true для ожидаемого пути.
     */
    const isPath = (pathname: string) => {
      if (typeof path === 'string') return pathname === path;
      if (path instanceof RegExp) return path.test(pathname);
      return path(pathname);
    };
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && isPath(new URL(response.url()).pathname),
      { timeout: this.caseData.responseTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${this.caseData.responseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: this.caseData.responseTimeoutMs }));
  }

  /**
   * Открывает путь стенда: ждём только DOM, нужные элементы и ответы ждут вызывающие методы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.readCredentials().baseUrl).href, {
        timeout: this.caseData.responseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Входит техником A через форму входа и выбирает портал TECHNICIAN. Стенд теряет ранний клик
   * "Access now" и иногда зависает на транзитной странице "/": клик повторяется, с "/" открывается
   * папка Cal ID.
   */
  async logInTechnicianA(): Promise<void> {
    const { baseUrl, email, password } = data.readCredentials();
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A'}]`, async () => {
      await this.page.goto(baseUrl, {
        timeout: this.caseData.responseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: this.caseData.responseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться входа в портал [учётная_запись=${'TECH_A'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: this.caseData.responseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    this.ownerLoggedIn = true;
    if (isPortalUrl(new URL(this.page.url()))) return;
    // Ссылки магазинов приложений появляются после загрузки пользователя: раньше клик теряется.
    await this.waitForSlowElement(this.page.locator('a[href*="play.google.com"]').first());
    const accessNow = this.page.getByText(data.texts.accessNow, { exact: true }).first();
    const target = new URL(data.routes.publicFolder, baseUrl).href;
    await test.step(`Выбрать портал TECHNICIAN [кнопка=${data.texts.accessNow}]`, () =>
      expect(async () => {
        const { pathname } = new URL(this.page.url());
        if (pathname.startsWith(data.routes.onboarding))
          await accessNow.click({ timeout: data.portalAttemptMs });
        else if (!isPortalUrl(new URL(this.page.url())))
          await this.page.goto(target, { timeout: data.portalAttemptMs, waitUntil: 'commit' });
        await this.page.waitForURL(isPortalUrl, {
          timeout: data.portalAttemptMs,
          waitUntil: 'commit',
        });
      }).toPass({ timeout: data.portalTimeoutMs }));
  }

  /**
   * Догружает порции списка папки прокруткой, как пользователь, пока строка не появится в DOM:
   * записи других тестов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.trackResponse('GET', data.api.folderList);
      await this.openRoute(`${route}${data.routes.folderQuery}`);
      await test.step(`Дождаться порции списка папки [вкладка=${folder}, попытка=${attempt}]`, () =>
        listed);
      await this.waitForSlowElement(this.page.locator('app-table-body-row').first());
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Находит исходный профиль "AAT-REAL ECMTCM public" в PUBLIC папки Cal ID и читает его id
   * из test-id строки списка.
   * @returns Идентификатор исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    const row = this.getProfileRow(this.caseData.sourceProfileName);
    await this.openFolderAtRow('public', row);
    if ((await row.count()) === 0)
      throw new Error(
        `Нет профиля ${this.caseData.sourceProfileName} в PUBLIC ${this.caseData.calId}`,
      );
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(testId.replace(data.profileRowTestIdPrefix, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Неожиданный test-id: ${testId}`);
    return id;
  }

  /**
   * Открывает вкладку INFO профиля по id и дожидается меню профиля.
   * @param folder Вкладка раздела ECU Profiles.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: ProfileFolder, id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /**
   * Выбирает опцию меню 3dot страницы профиля.
   * @param option Текст опции меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Создаёт public-копию кейса: Copy исходного профиля (копия попадает в DRAFT) и Publish в корень
   * PUBLIC. Id копии берётся из ответа стенда на "Create" окна копирования.
   * @param sourceId Идентификатор исходного профиля.
   * @param name Имя копии.
   */
  async createPublicCopy(sourceId: number, name: string): Promise<void> {
    await this.openProfileInfo('public', sourceId);
    const copyName = this.trackResponse('PUT', data.api.copyName);
    await this.selectProfileOption(data.texts.copy);
    await test.step(`Дождаться имени копии [путь=${data.api.copyName}]`, () => copyName);
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.trackResponse('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.texts.create));
    const copied = await test.step(`Дождаться копии профиля [имя=${name}]`, () => created);
    await this.checkEqual(copied.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await copied.json()) as { id: number };
    this.ownProfileId = id;
    await this.click(this.getModalButton('app-info-modal', data.texts.ok));
    await this.waitFor(this.infoModalContent, 'detached');

    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.texts.publish);
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    await this.click(this.getWizardButton(this.caseData.texts.next));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.trackResponse('POST', data.api.buildPublish(id));
    await this.click(this.getWizardButton(data.texts.publish));
    const publish = await test.step(`Дождаться публикации [id=${id}]`, () => published);
    await this.checkEqual(publish.ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля: ждём этот переход.
    await this.checkUrl(this.page, new RegExp(`${data.routes.publicFolder}/profile/${id}/info`));
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /** Открывает вкладку "INFO" копии кейса и дожидается плашки рейт-тега. */
  async openOwnProfileInfo(): Promise<void> {
    await this.openRoute(this.caseData.routes.buildInfo('public', this.caseId));
    await this.waitForSlowElement(
      this.breadcrumbLast.filter({ hasText: formatExactText(this.caseData.profileName) }),
    );
    await this.waitForSlowElement(this.currentRateTag);
  }

  /**
   * Назначает открытому профилю рейт-тег через плашку поля "Rate" и тоггл; окно
   * "Confirm CHANGING RATE" (если появилось) подтверждается кнопкой "Confirm".
   * @param tag Название рейт-тега.
   */
  async applyRateTag(tag: string): Promise<void> {
    const current = (await this.currentRateTag.innerText()).trim();
    if (current === tag) return;
    await this.click(this.currentRateTag);
    await this.waitFor(this.openedRatesDropdown);
    const saved = this.trackResponse('PUT', data.api.rateTag);
    await this.click(this.getRateToggle(tag));
    const timeout = this.caseData.responseTimeoutMs;
    const confirmShown = this.rateConfirmButton.waitFor({ timeout }).then(
      () => true,
      () => false,
    );
    const needsConfirm =
      await test.step(`Дождаться смены рейт-тега или окна подтверждения [тег=${tag}]`, () =>
        Promise.race([saved.then(() => false), confirmShown]));
    if (needsConfirm) await this.click(this.rateConfirmButton);
    const response = await test.step(`Дождаться сохранения рейт-тега [тег=${tag}]`, () => saved);
    await this.checkEqual(response.ok(), true, `смена рейт-тега на ${tag} принята стендом`);
    await this.waitFor(this.currentRateTag.filter({ hasText: formatExactText(tag) }));
  }

  /**
   * Нажимает "Next" визарда "NEW SHARE" и дожидается ответа, загружающего следующий шаг.
   * @param path Путь запроса следующего шага.
   */
  async submitWizardStep(path: string): Promise<void> {
    const loaded = this.trackResponse(
      path === this.caseData.api.availableCalIds ? 'GET' : 'POST',
      (p) => p.startsWith(path),
    );
    const next = this.getShareWizardButton(this.caseData.texts.next);
    await this.waitFor(next.and(this.page.locator(':not(.disabled)')));
    await this.click(next);
    await test.step(`Дождаться ответа шага визарда [путь=${path}]`, () => loaded);
  }

  /**
   * Шарит копию кейса технику B со вкладки "INFO": 3dot → "Share with technician" → Email → "Next"
   * → Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" 3 → "Share".
   */
  async submitTechBShare(): Promise<void> {
    await this.openOwnProfileInfo();
    await this.selectProfileOption(this.caseData.texts.share);
    const emailInput = this.shareWizard.locator(
      `input[placeholder="${this.caseData.texts.emailPlaceholder}"]`,
    );
    await this.waitFor(emailInput);
    const suggested = this.trackResponse('GET', this.caseData.api.technicianEmails);
    await this.fill(emailInput, this.caseData.readTechBEmail(), { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${this.caseData.api.technicianEmails}]`, () =>
      suggested);
    await this.submitWizardStep(this.caseData.api.availableCalIds);
    const calId = this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', {
        hasText: formatExactText(this.caseData.calId),
      }),
    });
    await this.click(calId);
    await this.waitFor(calId.locator('.wizard-row__checkmark img'));
    await this.submitWizardStep(this.caseData.api.availableProfiles);
    const profile = this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${this.caseData.profileName}"]`,
    );
    await this.checkClass(profile, /(^|\s)_checked(\s|$)/);
    await this.submitWizardStep(this.caseData.api.uses);
    const usesInput = this.shareStep
      .locator('li.state-add-uses-item')
      .filter({
        has: this.page.locator('app-rate-label-name', {
          hasText: formatExactText(this.caseData.rateTag),
        }),
      })
      .locator('input[formcontrolname="usesToAdd"]');
    await this.fill(usesInput, String(this.caseData.sharedUses));
    const shared = this.trackResponse('POST', this.caseData.api.share);
    await this.click(this.getShareWizardButton('Share'));
    const response =
      await test.step(`Дождаться создания шары [uses=${this.caseData.sharedUses}]`, () => shared);
    await this.checkEqual(response.ok(), true, 'шара принята стендом');
    this.shared = true;
    this.sharedUsesGranted = this.caseData.sharedUses;
    await this.waitFor(this.shareWizard, 'detached');
  }

  /** Открывает вкладку "TECH-TO-TECH SHARING" копии кейса и дожидается плашки техника B. */
  async openOwnSharingTab(): Promise<void> {
    await this.openRoute(this.caseData.routes.buildSharing(this.caseId));
    await this.waitForSlowElement(this.techBPlate);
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
   * @returns true, если стенд принял изменение.
   */
  async submitUsesChange(uses: number): Promise<boolean> {
    const changed = this.trackResponse('POST', this.caseData.api.changeUses);
    await this.clickSubmit();
    const response = await test.step(`Дождаться изменения uses [uses=${uses}]`, () => changed);
    return response.ok();
  }

  /**
   * Нажимает "Submit" со значением кейса и учитывает принятые uses для Cleanup.
   * @param uses Значение поля "Uses to add".
   */
  async submitAcceptedUses(uses: number): Promise<void> {
    const accepted = await this.submitUsesChange(uses);
    if (accepted) this.acceptedUses += uses;
    await this.checkEqual(accepted, true, 'изменение uses принято стендом');
  }

  /**
   * Выполняет Preconditions: вход техником A, своя public-копия с "Rate X", шара технику B
   * с 3 uses, вкладка "TECH-TO-TECH SHARING" копии, Y с плашки и открытое окно "Add uses".
   */
  async prepareAddUsesNegativeCase(): Promise<void> {
    await this.logInTechnicianA();
    const sourceId = await this.findSourceProfileId();
    await this.createPublicCopy(sourceId, this.caseData.profileName);
    await this.openOwnProfileInfo();
    await this.applyRateTag(this.caseData.rateTag);
    await this.submitTechBShare();
    await this.openOwnSharingTab();
    this.initialUsesLeft = await this.readTechBUsesLeft();
    await this.checkMinimum(this.initialUsesLeft, 1, 'исходный остаток uses Y положительный');
    await this.openAddUsesModal();
  }

  /** Cleanup: закрывает окно "Add uses" иконкой закрытия, не нажимая "Submit". */
  async closeAddUsesModal(): Promise<void> {
    if (!(await this.addUsesModal.count())) return;
    await this.click(this.addUsesCloseButton);
    await this.waitFor(this.addUsesModal, 'detached');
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

  /**
   * Cleanup подготовки: "Add uses" на плашке техника B → минус uses, выданные шарой этого прогона,
   * → "Submit": у техника B остаётся остаток "Rate X", который был до прогона.
   */
  async restoreSharedUses(): Promise<void> {
    if (!this.shared || this.sharedUsesGranted === 0) return;
    await this.closeAddUsesModal();
    await this.openOwnSharingTab();
    await this.openAddUsesModal();
    const uses = -this.sharedUsesGranted;
    await this.fill(this.usesToAddInput, String(uses));
    const accepted = await this.submitUsesChange(uses);
    await this.checkEqual(accepted, true, 'возврат uses шары принят стендом');
    this.sharedUsesGranted = 0;
    await this.waitFor(this.addUsesModal, 'detached');
  }

  /** Cleanup: "Unshare" на плашке техника B → "Stop sharing" окна "STOP SHARING ECU PROFILE". */
  async stopTechBShare(): Promise<void> {
    if (this.ownProfileId === undefined || !this.shared) return;
    await this.closeAddUsesModal();
    await this.openOwnSharingTab();
    await this.hover(this.techBPlate);
    await this.click(this.unshareLink);
    await this.waitFor(this.stopSharingModal);
    const path = this.caseData.api.buildProfileShares(this.caseId);
    const deleted = this.trackResponse('DELETE', path);
    await this.click(
      this.stopSharingModal
        .locator('app-button')
        .filter({ hasText: formatExactText(this.caseData.texts.stopSharing) }),
    );
    const response =
      await test.step(`Дождаться отмены шары [техник=${this.caseData.techBName}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'отмена шары принята стендом');
    await this.waitFor(this.techBPlate, 'detached');
    this.shared = false;
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на
   * вкладках PUBLIC и DRAFT (подготовка могла упасть до публикации); если его нет, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      await this.openRoute(`${route}/profile/${id}/info`);
      const timeout = this.caseData.responseTimeoutMs;
      const menuShown = this.profileMenuButton.waitFor({ timeout }).then(() => true);
      const notFound = this.page.waitForURL(/\/wp\/notFound/, { timeout }).then(() => false);
      const outcome = Promise.race([menuShown, notFound]).catch(() => false);
      const isFound = await test.step(`Проверить наличие профиля [id=${id}]`, () => outcome);
      if (!isFound) continue;
      const { delete: deleteText } = this.caseData.texts;
      await this.selectProfileOption(deleteText);
      const deleted = this.trackResponse('DELETE', this.caseData.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', deleteText));
      const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
      await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
      return;
    }
  }

  /** Cleanup: удаляет копию этого прогона по id. */
  async deleteOwnProfile(): Promise<void> {
    if (this.ownProfileId === undefined) return;
    await this.deleteOwnProfileById(this.ownProfileId);
    this.ownProfileId = undefined;
  }

  /**
   * Выполняет Cleanup: "Add uses" −2 (Cleanup кейса), возврат uses шары, "Unshare" и удаление копии.
   */
  async cleanUpAddUsesNegativeCase(): Promise<void> {
    if (this.page.isClosed() || !this.ownerLoggedIn) return;
    await cleanUpAll([
      () => this.restoreAcceptedUses(),
      () => this.restoreSharedUses(),
      () => this.stopTechBShare(),
      () => this.deleteOwnProfile(),
    ]);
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
