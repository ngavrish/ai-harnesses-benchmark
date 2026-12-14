import { test, type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { isRunName } from '../testdata/runData.js';
import { SHARED_BASIC_ACCESS_MAPS as data } from '../testdata/sharedBasicAccessMaps.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { selectTechnicianPortal } from './SharedFullAccessMapsRecipient.js';

type SharedBasicAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedBasicAccessMapsFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Группа каталога мап: подгруппы — узлы дерева. */
type CatalogGroup = { id: number; subGroups?: CatalogGroup[] };

/** Каталог мап профиля: корни каталога модулей. */
type ProfileMapsBody = {
  ecuProfileMaps?: { ecm?: CatalogGroup | null; tcm?: CatalogGroup | null };
};

/**
 * Техник A кейса AA-900685-001: собственная public-копия "AAT-REAL RAM 4MB", её шара технику B
 * с тиром "Basic access" в окне "MY SHARED ECU PROFILES", каталог мап профиля; подготовка и уборка кейса.
 */
export class SharedBasicAccessMapsPage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

  private recipientCompanyId: number | undefined;

  /** Вход техником A выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /** Число узлов дерева мап профиля у владельца (контроль, что у профиля есть мапы). */
  ownerMapCount = 0;

  /**
   * Возвращает id собственной копии профиля, созданной в Preconditions.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Находит счётчик "N profiles" записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  get calIdCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит окно "MY SHARED ECU PROFILES".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит секцию "ALREADY SHARED" окна.
   * @returns Локатор секции.
   */
  get alreadySharedList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._shared'),
    });
  }

  /**
   * Находит секцию "AVAILABLE FOR SHARING" окна.
   * @returns Локатор секции.
   */
  get availableList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._to-share'),
    });
  }

  /**
   * Находит кнопку "Done" окна.
   * @returns Локатор кнопки.
   */
  get doneButton(): Locator {
    return this.profilesModal.locator('app-button.done-button');
  }

  /**
   * Находит строку профиля кейса в секции окна.
   * @param list Секция "ALREADY SHARED" или "AVAILABLE FOR SHARING".
   * @returns Локатор строки профиля.
   */
  findModalProfile(list: Locator): Locator {
    return list.locator(`li._ecu-profile[title="${data.profileName}"]`);
  }

  /**
   * Находит кнопку шаринга строки профиля кейса в заданном состоянии.
   * @param list Секция окна.
   * @param state Класс состояния: "_to-share" ("Share") или "_to-unshare" ("Unshare").
   * @returns Локатор кнопки.
   */
  findModalShareButton(list: Locator, state: '_to-share' | '_to-unshare'): Locator {
    return this.findModalProfile(list).locator(
      `.share-ecu-profiles-and-folders-tree__share-button.${state}`,
    );
  }

  /**
   * Находит контрол тира профиля кейса в секции "ALREADY SHARED".
   * @returns Локатор дропдауна тира.
   */
  get sharedTierControl(): Locator {
    return this.findModalProfile(this.alreadySharedList).locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown',
    );
  }

  /**
   * Находит выбранный тир профиля кейса в секции "ALREADY SHARED".
   * @returns Локатор названия тира.
   */
  get sharedTierValue(): Locator {
    return this.sharedTierControl.locator('app-dropdown-match .content');
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Открывает путь стенда: полная загрузка страниц стенда под нагрузкой бывает дольше минуты,
   * поэтому ждём только DOM, а нужные элементы и ответы API ждут вызывающие методы.
   * @param path Путь внутри веб-приложения.
   */
  override async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Открывает вкладку INFO профиля в папке Cal ID кейса (R672350BCA).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  override async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${route}/profile/${id}/info`);
    await this.waitForSlowElement(this.profileMenuButton);
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN; загрузка формы ждёт только DOM.
   */
  override async logIn(): Promise<void> {
    const { email, password } = data.ownerCredentials;
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(data.recipientCredentials.baseUrl, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await selectTechnicianPortal(this.page);
  }

  /**
   * Читает профили корня папки Cal ID через API списка с параметрами UI.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    const path = `${data.api.listBase}${folder}/${data.calId}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
        { timeout: data.slowResponseTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Создаёт public-копию профиля в корне Cal ID кейса: INFO → 3dot "Copy" → имя → "Create",
   * затем INFO копии в DRAFT → 3dot "Publish" → "Next" → "Publish".
   * @param templateId Идентификатор исходного профиля.
   * @param name Имя копии с меткой прогона.
   * @returns Идентификатор копии.
   */
  async createPublicCopy(templateId: number, name: string): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.menu.copy);
    await copyName();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const id = await this.submitProfileCopy(name);
    // Копия создана: Cleanup удалит её по имени даже при падении дальше.
    this.caseProfileId = id;

    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.menu.publish);
    await this.checkText(this.wizardTitle, data.stepTitles.publishFolder);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.stepTitles.publishConfirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getWizardButton('Publish'));
    const publishResponse = await published();
    await this.checkEqual(publishResponse.ok(), true, 'публикация профиля принята стендом');
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    return id;
  }

  /**
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileById(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.menu.delete);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили этого прогона с именем кейса из PUBLIC и DRAFT папки Cal ID.
   */
  async deleteRunProfiles(): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter(
        (item) => item.name === data.profileName && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает id компании техника B из ответа списка.
   */
  async openSharedByMe(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = (await (await listed()).json()) as { records?: SharedByMeRecord[] };
    await test.step(`Запомнить запись техника B [учётная_запись=${'TECH_B_EMAIL'}]`, () => {
      const email = data.recipientCredentials.email.toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (record?.companyId === undefined)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
      this.recipientCompanyId = record.companyId;
    });
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" записи Cal ID кейса у техника B и дожидается строки профиля.
   */
  async openProfilesModal(): Promise<void> {
    await this.openSharedByMe();
    const companyId = this.recipientCompanyId;
    if (companyId === undefined) throw new Error('Запись техника B не прочитана');
    await this.openUntilVisible(
      () => this.openRoute(`${data.routes.sharedByMe}/${companyId}`),
      this.calIdCountCell,
    );
    const lists = this.startApiWait('POST', data.api.sharedByMeProfiles);
    await this.click(this.calIdCountCell);
    await lists();
    await this.waitForSlowElement(this.profilesModal);
    await this.loadLazyListRow(
      this.availableList,
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
    await this.waitForSlowElement(
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
  }

  /**
   * Нажимает "Done" окна, дожидается сохранения шары и закрытия окна.
   */
  async submitDone(): Promise<void> {
    await this.submitUntilAccepted(
      this.doneButton,
      () => this.startApiWait('PUT', data.api.share),
      'изменение шары принято стендом',
    );
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Шарит профиль кейса технику B: "AVAILABLE FOR SHARING" → "Share" → "Done".
   */
  async submitRecipientShare(): Promise<void> {
    await this.openProfilesModal();
    if (await this.findModalProfile(this.alreadySharedList).count()) return;
    await this.click(this.findModalShareButton(this.availableList, '_to-share'));
    await this.waitFor(this.findModalShareButton(this.availableList, '_to-unshare'));
    await this.submitDone();
  }

  /**
   * Выбирает тир профиля кейса в секции "ALREADY SHARED" окна "MY SHARED ECU PROFILES" и нажимает "Done".
   * @param tier Название тира.
   */
  async selectSharedTier(tier: string): Promise<void> {
    await this.openProfilesModal();
    await this.waitForSlowElement(this.sharedTierValue);
    const current = await test.step(`Прочитать тир шары [профиль=${data.profileName}]`, async () =>
      ((await this.sharedTierValue.textContent()) ?? '').trim());
    const option = this.sharedTierControl
      .locator('app-dropdown-item:visible')
      .filter({ hasText: formatExactText(tier) });
    await this.click(this.sharedTierControl);
    await this.waitFor(option);
    await this.click(option);
    await this.checkText(this.sharedTierValue, formatExactText(tier));
    if (current !== tier) {
      await this.submitDone();
      return;
    }
    // Тир не изменился: стенду нечего сохранять, окно просто закрывается.
    await this.click(this.doneButton);
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Подсчитывает узлы каталога мап: группа и все её подгруппы.
   * @param group Группа каталога.
   * @returns Число узлов.
   */
  countCatalogNodes(group: CatalogGroup | null | undefined): number {
    if (!group) return 0;
    return (
      1 + (group.subGroups ?? []).reduce((sum, child) => sum + this.countCatalogNodes(child), 0)
    );
  }

  /**
   * Читает каталог мап профиля кейса у владельца через API стенда (запрос требует xsrf-заголовок).
   * @returns Число узлов дерева мап профиля.
   */
  async readOwnerMapCount(): Promise<number> {
    const path = `${data.api.profileMaps}${this.caseId}`;
    const body = await test.step(`Прочитать каталог мап профиля [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Каталог мап: HTTP ${response.status}`);
        const { ecuProfileMaps } = (await response.json()) as ProfileMapsBody;
        return { ecuProfileMaps };
      }, path));
    return (
      this.countCatalogNodes(body.ecuProfileMaps?.ecm) +
      this.countCatalogNodes(body.ecuProfileMaps?.tcm)
    );
  }

  /**
   * Preconditions техника A: вход, уборка остатков прогона, public-копия "AAT-REAL RAM 4MB",
   * шара технику B, тир "Basic access" + "Done" и число мап профиля у владельца.
   */
  async prepareOwnerShare(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteRunProfiles();
    const profiles = await this.readFolderProfiles('public');
    const source = profiles.find((item) => item.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    await this.createPublicCopy(source.id, data.profileName);
    await this.submitRecipientShare();
    await this.selectSharedTier(data.basicAccessTier);
    this.ownerMapCount = await this.readOwnerMapCount();
  }

  /**
   * Cleanup техника A: удаление копии этого прогона (удаление снимает шару с получателя).
   */
  async cleanUpOwnerShare(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    await cleanUpAll([() => this.deleteRunProfiles()]);
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900685-001: техник B открывает в ECU Editor чужой профиль, расшаренный с "Basic access",
   * и не видит в дереве ни одной мапы.
   * @param fixtures Техник A после Preconditions, техник B в отдельной сессии и текст пункта 1.1.
   */
  static async checkNoMapsAvailable({
    sharedBasicAccessPage: page,
    sharedBasicAccessRecipient: recipient,
    expectedResult,
  }: SharedBasicAccessFixtures): Promise<void> {
    const { expected } = data;
    // У владельца мапы есть: иначе пустое дерево получателя ничего бы не доказывало.
    await page.checkMinimum(page.ownerMapCount, 1, 'узлов дерева мап профиля у владельца');

    // Шаг 1: техник B открывает профиль в ECU Editor и просматривает дерево мап.
    await recipient.openProfileInEditor();
    await recipient.waitForPlaceholder();

    // 1.1 — нет доступных мап: плейсхолдер вместо списка, в дереве ни корня, ни узлов мап.
    await recipient.checkText(
      recipient.editorPlaceholder,
      formatExactText(data.placeholderText),
      expected.noMaps,
    );
    await recipient.checkElementCount(recipient.getMapRoot(data.mapRoot), 0, expected.noMaps);
    await recipient.checkElementCount(recipient.treeNodeTitles, 0, expectedResult);
  }
}
