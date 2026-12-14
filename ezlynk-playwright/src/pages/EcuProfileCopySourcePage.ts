import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_COPY_SOURCE as data } from '../testdata/ecuProfileCopySource.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type CopySourceFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopySourceFixtures.js').test>[2]
>[0];

type ProfileRecord = { id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Папка Cal ID F_SUPERDUTY_1112_67LCA на вкладке DRAFT с черновыми копиями, тултип серой иконки
 * копии со ссылкой на оригинал, страница оригинала и меню профиля в ECU Editor для подготовки копий.
 */
export class EcuProfileCopySourcePage extends EcuProfileCreationPage {
  private sessionReady = false;

  private originalProfileId: number | undefined;

  private substituteProfileId: number | undefined;

  private derivativeProfileId: number | undefined;

  /** Идентификаторы черновиков, созданных в этом прогоне. */
  private readonly createdIds = new Set<number>();

  /**
   * Возвращает идентификатор public-профиля "AAT-REAL ECMTCM public".
   * @returns Идентификатор оригинала.
   */
  get originalId(): number {
    if (this.originalProfileId === undefined)
      throw new Error(`Нет профиля ${data.originalName} в PUBLIC ${data.calId}`);
    return this.originalProfileId;
  }

  /**
   * Находит строку черновой копии существующего оригинала в папке DRAFT.
   * @returns Локатор строки таблицы.
   */
  get substituteRow(): Locator {
    if (this.substituteProfileId === undefined)
      throw new Error(`Копия ${data.substituteName} не создана`);
    return this.getProfileRowById(this.substituteProfileId);
  }

  /**
   * Находит строку копии удалённого профиля в папке DRAFT.
   * @returns Локатор строки таблицы.
   */
  get derivativeRow(): Locator {
    if (this.derivativeProfileId === undefined)
      throw new Error(`Копия ${data.derivativeName} не создана`);
    return this.getProfileRowById(this.derivativeProfileId);
  }

  /**
   * Находит ссылку с именем оригинала в тултипе копии существующего профиля.
   * @returns Локатор ссылки a.source-link.
   */
  get originalLink(): Locator {
    return this.getSourceTooltip(this.substituteRow).locator(data.tooltip.link);
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @param name Имя открытого в редакторе профиля.
   * @returns Локатор кнопки меню профиля.
   */
  getEditorMenuToggle(name: string): Locator {
    return this.page.locator(data.editor.menuToggle).filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит опцию меню профиля в шапке ECU Editor.
   * @param option Текст опции.
   * @returns Локатор пункта меню.
   */
  getEditorMenuItem(option: string): Locator {
    return this.page.locator(data.editor.menuItems).filter({ hasText: formatExactText(option) });
  }

  /**
   * Находит серую иконку копии в строке профиля.
   * @param row Строка профиля в папке Cal ID.
   * @returns Локатор иконки copy-solid.svg.
   */
  getCopyIcon(row: Locator): Locator {
    return row.locator(data.tooltip.icon);
  }

  /**
   * Находит содержимое тултипа источника копии в строке профиля.
   * @param row Строка профиля в папке Cal ID.
   * @returns Локатор компонента app-ecu-profile-source.
   */
  getSourceTooltip(row: Locator): Locator {
    return row.locator(data.tooltip.content);
  }

  /**
   * Открывает меню профиля в ECU Editor и выбирает опцию. Редактор (AngularJS) теряет клик по кнопке,
   * пока не загрузился, поэтому кнопка нажимается повторно, только пока опция не видна.
   * @param name Имя открытого в редакторе профиля.
   * @param option Текст опции меню.
   */
  async selectEditorMenuOption(name: string, option: string): Promise<void> {
    const toggle = this.getEditorMenuToggle(name);
    const item = this.getEditorMenuItem(option);
    await test.step(`Дождаться меню профиля в ECU Editor [профиль=${name}]`, () =>
      toggle.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await test.step(`Открыть меню профиля в ECU Editor [опция=${option}]`, () =>
      expect(async () => {
        if (!(await item.isVisible())) await toggle.click();
        await item.waitFor({ state: 'visible', timeout: data.menuRetryTimeoutMs });
      }).toPass({ timeout: data.editorTimeoutMs }));
    await this.click(item);
  }

  /**
   * Создаёт черновую копию профиля через меню ECU Editor и запоминает её id из адреса редактора,
   * куда приложение переходит в той же вкладке после создания.
   * @param fromId Идентификатор копируемого профиля.
   * @param fromName Имя копируемого профиля.
   * @param option Опция меню: "Create editable copy" для public, "Create a copy" для draft.
   * @param name Имя создаваемой копии.
   * @returns Идентификатор созданной копии.
   */
  async createEditorCopy(
    fromId: number,
    fromName: string,
    option: string,
    name: string,
  ): Promise<number> {
    const fromPath = `${data.routes.editor}${fromId}`;
    await this.openRoute(fromPath);
    await this.selectEditorMenuOption(fromName, option);
    // Хост окна копирования нулевого размера: ждём поле имени внутри него.
    const nameInput = this.page.locator(`${data.editor.copyModal} input[formcontrolname="name"]`);
    await this.waitFor(nameInput);
    await this.fill(nameInput, name);
    await this.checkValue(nameInput, name);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
      data.apiTimeoutMs,
    );
    await this.click(this.getModalButton(data.editor.copyModal, data.editor.createButton));
    await this.checkEqual((await created()).ok(), true, `копия ${name} принята стендом`);
    // Тело ответа POST не читается: id копии берётся из адреса редактора после перехода.
    await test.step(`Дождаться ECU Editor копии [путь=${data.routes.editor}, копия=${name}]`, () =>
      this.page.waitForURL(
        (url) => {
          const copyId = this.parseEditorId(url.pathname);
          return copyId !== undefined && copyId !== fromId;
        },
        { timeout: data.editorTimeoutMs },
      ));
    const id = this.parseEditorId(new URL(this.page.url()).pathname);
    if (id === undefined || id === fromId || data.protectedIds.includes(id))
      throw new Error(`Неожиданный адрес ECU Editor копии: ${this.page.url()}`);
    this.createdIds.add(id);
    return id;
  }

  /**
   * Извлекает id профиля из пути ECU Editor.
   * @param pathname Путь страницы.
   * @returns Идентификатор профиля либо undefined, если путь не редактора.
   */
  parseEditorId(pathname: string): number | undefined {
    const match = /^\/wp\/ecueditor\/(\d+)/.exec(pathname);
    return match?.[1] ? Number(match[1]) : undefined;
  }

  /**
   * Находит черновик кейса в списке DRAFT: созданный в этом прогоне по id или остаток с именем кейса.
   * Защищённые профили не возвращаются никогда.
   * @param profiles Профили корня Cal ID на вкладке DRAFT.
   * @returns Найденный черновик либо undefined.
   */
  findCaseDraft(profiles: ProfileRecord[]): ProfileRecord | undefined {
    const names = [data.substituteName, data.sourceName, data.derivativeName];
    return profiles.find(
      (profile) =>
        !data.protectedIds.includes(profile.id) &&
        (this.createdIds.has(profile.id) || names.includes(profile.name)),
    );
  }

  /**
   * Удаляет из DRAFT все черновики кейса этого варианта через 3dot → "Delete".
   */
  async deleteCaseDrafts(): Promise<void> {
    if (!this.sessionReady) return;
    let { profiles = [] } = await this.openFolder('draft');
    let leftover = this.findCaseDraft(profiles);
    let lastDeletedId: number | undefined;
    while (leftover) {
      if (leftover.id === lastDeletedId)
        throw new Error(`Черновик ${leftover.id} остался в DRAFT после удаления`);
      const row = this.getProfileRowById(leftover.id);
      await this.waitFor(row);
      await this.deleteProfileRow(row);
      lastDeletedId = leftover.id;
      ({ profiles = [] } = await this.openFolder('draft'));
      leftover = this.findCaseDraft(profiles);
    }
    this.createdIds.clear();
  }

  /**
   * Удаляет промежуточный черновик "AA-900296 source" через 3dot → "Delete" на вкладке DRAFT.
   * @param sourceId Идентификатор промежуточного черновика.
   */
  async deleteSourceDraft(sourceId: number): Promise<void> {
    if (data.protectedIds.includes(sourceId))
      throw new Error(`Профиль ${sourceId} защищён от удаления`);
    await this.openFolder('draft');
    const row = this.getProfileRowById(sourceId);
    await this.waitFor(row);
    await this.deleteProfileRow(row);
    this.createdIds.delete(sourceId);
  }

  /**
   * Открывает папку Cal ID на вкладке DRAFT и дожидается строки нужной копии.
   * @param row Строка копии, которую нужно дождаться.
   */
  async openDraftFolder(row: Locator): Promise<void> {
    await this.openFolder('draft');
    await this.waitFor(row);
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков кейса, копии из ECU Editor
   * ("AA-900296 copy" и "AA-900296 source" от public-оригинала, "AA-900296 derivative" от source),
   * удаление source и открытие папки Cal ID на вкладке DRAFT.
   */
  async prepareCopySourceCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.deleteCaseDrafts();
    this.originalProfileId = findSeededProfile(data.originalName)?.id;
    const { originalId } = this;
    const { publicCopyOption, draftCopyOption } = data.editor;
    this.substituteProfileId = await this.createEditorCopy(
      originalId,
      data.originalName,
      publicCopyOption,
      data.substituteName,
    );
    const sourceId = await this.createEditorCopy(
      originalId,
      data.originalName,
      publicCopyOption,
      data.sourceName,
    );
    this.derivativeProfileId = await this.createEditorCopy(
      sourceId,
      data.sourceName,
      draftCopyOption,
      data.derivativeName,
    );
    await this.deleteSourceDraft(sourceId);
    await this.openDraftFolder(this.substituteRow);
    await this.waitFor(this.derivativeRow);
  }

  /**
   * Сценарий AA-900296-001: тултип иконки копии показывает ссылку на оригинал, ссылка открывает
   * вкладку "INFO" оригинала, а тултип копии удалённого профиля сообщает об удалении.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCopySourceTooltips({
    copySourcePage: page,
    expectedResult,
  }: CopySourceFixtures): Promise<void> {
    const { expected, tooltip } = data;

    // Шаг 1: навести на иконку копии; 1.1: тултип с именем оригинала, имя — ссылка на оригинал.
    await page.hoverUntilVisible(
      page.getCopyIcon(page.substituteRow),
      page.getSourceTooltip(page.substituteRow),
    );
    // Текст тултипа есть в DOM и в скрытом состоянии, поэтому сначала проверяется видимость.
    await page.checkVisibility(page.getSourceTooltip(page.substituteRow), expected.originalTooltip);
    await page.checkText(
      page.getSourceTooltip(page.substituteRow),
      tooltip.originalText,
      expected.originalTooltip,
    );
    await page.checkText(
      page.originalLink,
      formatExactText(data.originalName),
      expected.originalTooltip,
    );
    await page.checkAttribute(
      page.originalLink,
      'href',
      new RegExp(`${data.routes.publicFolder}/profile/${page.originalId}/info$`),
      {},
      expected.originalTooltip,
    );

    // Шаг 2: нажать имя оригинала; 2.1: в той же вкладке открыта вкладка "INFO" оригинала.
    await page.click(page.originalLink);
    await page.checkUrl(
      page.page,
      new RegExp(`${data.routes.publicFolder}/profile/${page.originalId}/info(?:[?#].*)?$`),
      {},
      expected.infoTab,
    );
    await page.checkText(page.activeProfileTab, data.infoTab, expected.infoTab);
    await page.checkText(page.breadcrumbLast, formatExactText(data.originalName), expected.infoTab);

    // Шаг 3: вернуться в папку Cal ID на вкладке DRAFT.
    await page.openDraftFolder(page.derivativeRow);

    // Шаг 4: навести на иконку копии удалённого профиля; 4.1: тултип об удалённом оригинале.
    await page.hoverUntilVisible(
      page.getCopyIcon(page.derivativeRow),
      page.getSourceTooltip(page.derivativeRow),
    );
    await page.checkVisibility(page.getSourceTooltip(page.derivativeRow), expected.deletedTooltip);
    await page.checkElementCount(
      page.getSourceTooltip(page.derivativeRow).locator(tooltip.link),
      0,
      expected.deletedTooltip,
    );
    await page.checkText(
      page.getSourceTooltip(page.derivativeRow),
      tooltip.deletedText,
      expectedResult,
    );
  }
}
