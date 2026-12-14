import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_ADD_USES_MODAL as data } from '../testdata/ecuProfileAddUsesModal.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileSharedRateChangeInfoPage } from './EcuProfileSharedRateChangeInfoPage.js';
import { formatExactText } from './EcuProfileReplacePage.js';

type AddUsesModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAddUsesModalFixtures.js').test>[2]
>[0];

/** Запись Cal ID в шарах техника на странице "SHARED BY ME". */
type CalIdShare = { id: number; type: number };

/** Остаток uses техника B по рейт-тегу кейса, записанный в Preconditions. */
type TechBUses = { companyId: number; original: number };

/** Данные подготовки шары, общие для кейсов окна "Add uses" (копия, рейт-тег, uses шары). */
export type AddUsesShareData = Omit<
  typeof data,
  'caseId' | 'title' | 'metadata' | 'usesToAdd' | 'totalUses' | 'expected'
>;

/**
 * Вкладка "TECH-TO-TECH SHARING" собственной public-копии "AAT-REAL ECMTCM public" техника A и окно
 * "Add uses" на плашке техника B (кейс AA-900359-001). Preconditions: копия с рейт-тегом "Rate Y",
 * шара технику B с "Add uses:" 2; Cleanup — закрытие окна без "Submit", "Unshare" → "Stop sharing",
 * удаление копии и исходный остаток uses техника B по "Rate Y".
 */
export class EcuProfileAddUsesModalPage extends EcuProfileSharedRateChangeInfoPage {
  /** Идентификатор собственной копии кейса. */
  private ownProfileId: number | undefined;
  /** Техник A вошёл: Cleanup имеет смысл. */
  private ownerLoggedIn = false;
  /** Шара технику B создана: Cleanup снимает её. */
  private shared = false;
  /** Исходный остаток uses техника B по рейт-тегу кейса; undefined — тестом не менялся. */
  private techBUses: TechBUses | undefined;

  /**
   * Данные подготовки кейса; наследники подставляют свою копию и рейт-тег.
   * @returns Данные кейса AA-900359-001.
   */
  protected get caseData(): AddUsesShareData {
    return data;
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
   * Находит заголовок окна "Add uses".
   * @returns Локатор заголовка.
   */
  get addUsesTitle(): Locator {
    return this.addUsesModal.locator('app-modal-title .title');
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
   * Возвращает идентификатор собственной копии кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.ownProfileId === undefined) throw new Error('Копия кейса не создана');
    return this.ownProfileId;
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
   * Находит редактируемые элементы в содержимом пары окна "Add uses".
   * @param label Подпись пары.
   * @returns Локатор полей ввода внутри пары.
   */
  getModalPairEditors(label: string): Locator {
    return this.getModalPair(label)
      .locator('app-pair-content')
      .locator(this.caseData.editableSelector);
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
   * Находит строку рейт-тега на экране Cal ID записи техника страницы "SHARED BY ME".
   * @param tag Название рейт-тега.
   * @returns Локатор строки.
   */
  getUsesGroupRow(tag: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('app-rate-label-name', { hasText: formatExactText(tag) }),
    });
  }

  /**
   * Подписывается на ответ стенда до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param isPath Проверка пути запроса.
   * @returns Ожидание ответа.
   */
  trackResponse(method: string, isPath: (path: string) => boolean): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && isPath(new URL(response.url()).pathname),
      { timeout: this.caseData.responseTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Ставит ожидание ответа стенда для шагов базовых классов (копирование, публикация): стенд
   * публикует копию дольше минуты, поэтому ожидание не короче caseData.responseTimeoutMs.
   * @param description Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @param timeout Сколько ждать ответа по мнению базового класса.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  override startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    return super.startSlowResponseWait(
      description,
      predicate,
      Math.max(timeout, this.caseData.responseTimeoutMs),
    );
  }

  /**
   * Читает JSON-ответ API стенда в сессии техника A.
   * @param path Путь API.
   * @returns Тело ответа.
   */
  async readApi<T>(path: string): Promise<T> {
    return test.step(`Прочитать ответ API [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, this.caseData.readBaseUrl()).href,
        {
          timeout: this.caseData.responseTimeoutMs,
        },
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as T;
    });
  }

  /**
   * Находит компанию техника B в списке "SHARED BY ME" техника A.
   * @returns Идентификатор компании или undefined, если шар технику B нет.
   */
  async findTechBCompanyId(): Promise<number | undefined> {
    const body = await this.readApi<{
      records?: { companyId?: number; companyEmail?: string }[];
    }>(this.caseData.api.sharedByMe);
    const email = this.caseData.readTechBEmail().toLowerCase();
    return body.records?.find((item) => item.companyEmail?.toLowerCase() === email)?.companyId;
  }

  /**
   * Находит запись Cal ID кейса в шарах техника.
   * @param companyId Компания техника.
   * @returns Запись Cal ID или undefined.
   */
  async findCalIdShare(companyId: number): Promise<CalIdShare | undefined> {
    const body = await this.readApi<{ records?: (CalIdShare & { name: string })[] }>(
      this.caseData.api.buildCompanyCalIds(companyId),
    );
    return body.records?.find((item) => item.name === this.caseData.calId);
  }

  /**
   * Читает uses техника по рейт-тегу кейса в Cal ID кейса.
   * @param companyId Компания техника.
   * @returns Остаток uses (0, если записи Cal ID нет).
   */
  async readRateUses(companyId: number): Promise<number> {
    const share = await this.findCalIdShare(companyId);
    if (!share) return 0;
    const body = await this.readApi<{
      records?: { rate: { name: string }; usesLeft: number }[];
    }>(this.caseData.api.buildCalIdGroups(companyId, share));
    return body.records?.find((item) => item.rate.name === this.caseData.rateTag)?.usesLeft ?? 0;
  }

  /**
   * Меняет uses техника по рейт-тегу кейса окном "Add uses" экрана Cal ID страницы "SHARED BY ME"
   * (отрицательное значение убирает uses).
   * @param companyId Компания техника.
   * @param delta Сколько uses добавить.
   */
  async updateRateUses(companyId: number, delta: number): Promise<void> {
    if (delta === 0) return;
    const share = await this.findCalIdShare(companyId);
    if (!share) throw new Error(`Нет записи ${this.caseData.calId} в шарах компании ${companyId}`);
    await this.openRoute(this.caseData.routes.buildCalIdShare(companyId, share));
    const row = this.getUsesGroupRow(this.caseData.rateTag);
    await this.waitForSlowElement(row);
    await this.hover(row);
    await this.click(row.locator('.action-link').filter({ hasText: this.caseData.texts.addUses }));
    await this.waitFor(this.usesToAddInput);
    await this.fill(this.usesToAddInput, String(delta));
    const changed = this.trackResponse('POST', (path) => path === this.caseData.api.changeUses);
    await this.click(this.submitButton);
    const response = await test.step(`Дождаться изменения uses [delta=${delta}]`, () => changed);
    await this.checkEqual(response.ok(), true, 'изменение uses принято стендом');
    await this.waitFor(this.usesToAddInput, 'detached');
  }

  /**
   * Preconditions: записывает uses техника B по рейт-тегу кейса и обнуляет их, чтобы шара
   * с "Add uses:" 2 дала остаток ровно 2.
   */
  async resetTechBUses(): Promise<void> {
    const companyId = await this.findTechBCompanyId();
    if (companyId === undefined) return;
    const original = await this.readRateUses(companyId);
    this.techBUses = { companyId, original };
    await this.updateRateUses(companyId, -original);
  }

  /** Cleanup: возвращает технику B записанный остаток uses по рейт-тегу кейса. */
  async restoreTechBUses(): Promise<void> {
    if (!this.techBUses) return;
    const { companyId, original } = this.techBUses;
    const current = await this.readRateUses(companyId);
    await this.updateRateUses(companyId, original - current);
    await this.checkEqual(
      await this.readRateUses(companyId),
      original,
      'uses техника B восстановлены',
    );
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
   * → Cal ID → "Next" → профиль отмечен → "Next" → "Add uses:" 2 → "Share".
   */
  async submitTechBShare(): Promise<void> {
    await this.openOwnProfileInfo();
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(this.caseData.texts.share));
    const emailInput = this.shareWizard.locator(
      `input[placeholder="${this.caseData.texts.emailPlaceholder}"]`,
    );
    await this.waitFor(emailInput);
    const suggested = this.trackResponse(
      'GET',
      (path) => path === this.caseData.api.technicianEmails,
    );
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
    const shared = this.trackResponse('POST', (path) => path === this.caseData.api.share);
    await this.click(this.getShareWizardButton('Share'));
    const response =
      await test.step(`Дождаться создания шары [uses=${this.caseData.sharedUses}]`, () => shared);
    await this.checkEqual(response.ok(), true, 'шара принята стендом');
    this.shared = true;
    await this.waitFor(this.shareWizard, 'detached');
  }

  /** Открывает вкладку "TECH-TO-TECH SHARING" копии кейса и дожидается плашки техника B. */
  async openOwnSharingTab(): Promise<void> {
    await this.openRoute(this.caseData.routes.buildSharing(this.caseId));
    await this.waitForSlowElement(this.techBPlate);
  }

  /**
   * Выполняет Preconditions: вход техником A, обнуление uses техника B по "Rate Y", собственная
   * public-копия "AAT-REAL ECMTCM public" с рейт-тегом "Rate Y", шара технику B с "Add uses:" 2;
   * стартовая страница — вкладка "TECH-TO-TECH SHARING (1)" копии.
   */
  async prepareAddUsesModalCase(): Promise<void> {
    await this.logInTechnician('TECH_A');
    this.ownerLoggedIn = true;
    const source = (await this.readPublicProfiles()).find(
      (item) => item.name === this.caseData.sourceProfileName,
    );
    if (!source)
      throw new Error(
        `Нет профиля ${this.caseData.sourceProfileName} в PUBLIC ${this.caseData.calId}`,
      );
    await this.resetTechBUses();
    this.ownProfileId = await this.createPublicProfile(source.id, this.caseData.profileName);
    await this.openOwnProfileInfo();
    await this.applyRateTag(this.caseData.rateTag);
    await this.submitTechBShare();
    if (!this.techBUses) {
      const companyId = await this.findTechBCompanyId();
      if (companyId !== undefined) this.techBUses = { companyId, original: 0 };
    }
    await this.openOwnSharingTab();
  }

  /** Cleanup: закрывает окно "Add uses" иконкой закрытия, не нажимая "Submit". */
  async closeAddUsesModal(): Promise<void> {
    if (!(await this.addUsesModal.count())) return;
    await this.click(this.addUsesCloseButton);
    await this.waitFor(this.addUsesModal, 'detached');
  }

  /** Cleanup: "Unshare" на плашке техника B → "Stop sharing" окна "STOP SHARING ECU PROFILE". */
  async stopTechBShare(): Promise<void> {
    if (this.ownProfileId === undefined || !this.shared) return;
    await this.openOwnSharingTab();
    await this.hover(this.techBPlate);
    await this.click(this.unshareLink);
    await this.waitFor(this.stopSharingModal);
    const path = this.caseData.api.buildProfileShares(this.caseId);
    const deleted = this.trackResponse('DELETE', (requestPath) => requestPath === path);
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
   * Cleanup: удаляет копию кейса этого прогона; если подготовка упала до получения id, копия ищется
   * по имени с меткой прогона в PUBLIC и DRAFT папки Cal ID.
   */
  async deleteOwnProfile(): Promise<void> {
    if (this.ownProfileId !== undefined) {
      await this.deleteProfileById(this.ownProfileId);
      this.ownProfileId = undefined;
    }
    for (const folder of ['public', 'draft'] as const) {
      const { profiles = [] } = await this.readApi<{ profiles?: { id: number; name: string }[] }>(
        this.caseData.api.buildFolderList(folder),
      );
      const leftovers = profiles.filter(
        (item) => item.name === this.caseData.profileName && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteFolderProfile(folder, leftover.id);
    }
  }

  /**
   * Удаляет профиль кейса через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteFolderProfile(folder: 'public' | 'draft', id: number): Promise<void> {
    if (folder === 'public') return this.deleteProfileById(id);
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(this.caseData.texts.delete);
    const deleted = this.trackResponse('DELETE', (path) => path === this.caseData.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', this.caseData.texts.delete));
    const response = await test.step(`Дождаться удаления профиля [id=${id}]`, () => deleted);
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Выполняет Cleanup: окно "Add uses" без "Submit", шара технику B, копия кейса и исходный
   * остаток uses техника B по "Rate Y".
   */
  async cleanUpAddUsesModalCase(): Promise<void> {
    if (this.page.isClosed() || !this.ownerLoggedIn) return;
    await cleanUpAll([
      () => this.closeAddUsesModal(),
      () => this.stopTechBShare(),
      () => this.deleteOwnProfile(),
      () => this.restoreTechBUses(),
    ]);
  }

  /**
   * Сценарий AA-900359-001: "Add uses" на плашке техника B открывает окно с полями "Uses left",
   * "Uses to add", "Total uses" и кнопкой "Submit"; "Total uses" = "Uses left" + "Uses to add".
   * @param fixtures Подготовленная вкладка кейса и текст пункта 2.1.
   */
  static async checkAddUsesModalTotal({
    addUsesModalPage: page,
    expectedResult,
  }: AddUsesModalFixtures): Promise<void> {
    const { expected, texts } = data;

    // Шаг 1: ссылка "Add uses" на плашке техника B.
    await page.hover(page.techBPlate);
    await page.click(page.addUsesLink);

    // 1.1: окно "Add uses" с полями "Uses left", "Uses to add", "Total uses" и кнопкой "Submit".
    await page.checkVisibility(page.addUsesModal, expected.modalOpened);
    await page.checkText(
      page.addUsesTitle,
      formatExactText(texts.modalTitle),
      expected.modalOpened,
    );
    for (const label of [texts.usesLeft, texts.usesToAdd, texts.totalUses])
      await page.checkVisibility(page.getModalPair(label), expected.modalOpened);
    await page.checkVisibility(
      [
        page.getModalAmount(texts.usesLeft),
        page.usesToAddInput,
        page.getModalAmount(texts.totalUses),
      ],
      expected.modalOpened,
    );
    await page.checkVisibility(page.submitButton, expected.modalOpened);

    // 1.2: "Uses left" недоступно для редактирования и содержит 2.
    await page.checkText(
      page.getModalAmount(texts.usesLeft),
      formatExactText(String(data.sharedUses)),
      expected.usesLeft,
    );
    await page.checkElementCount(page.getModalPairEditors(texts.usesLeft), 0, expected.usesLeft);

    // Шаг 2: целое число 3 в поле "Uses to add".
    await page.fill(page.usesToAddInput, String(data.usesToAdd));
    await page.checkValue(page.usesToAddInput, String(data.usesToAdd));

    // 2.1: "Total uses" недоступно для редактирования и содержит 5.
    await page.checkText(
      page.getModalAmount(texts.totalUses),
      formatExactText(String(data.totalUses)),
      expectedResult,
    );
    await page.checkElementCount(page.getModalPairEditors(texts.totalUses), 0, expectedResult);
  }
}
