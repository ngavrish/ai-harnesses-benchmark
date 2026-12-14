import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as data } from '../testdata/ecuProfileNewShare.w5-1.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.w5.js';
import { CustomersEmptyListPage } from './CustomersEmptyListPage.w2.w5-1.js';

/** Ответ списка корневой папки Cal ID: профили и папки. */
export type RecipientList = {
  profiles?: { id: number; name: string }[];
  folders?: { id: number; name: string }[];
};

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Техник-получатель кейса AA-900488-001 в отдельной сессии браузера: подтверждённый логин
 * с аккаунтом техника "AA-900488 tech", корневая папка Cal ID на вкладке "PUBLIC (N)"
 * и ECU Editor полученного профиля.
 */
export class ShareRecipientTechnician extends CustomersEmptyListPage {
  /** Вкладка ECU Editor получателя; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(page: Page) {
    super(page, data.readEnv('WEB_BASE_URL'));
  }

  /**
   * Выполняет действие получателя; при таймауте добавляет в ошибку название действия и локатор.
   * @param name Описание действия в отчёте.
   * @param operation Асинхронная операция.
   * @param delayBefore Нужно ли выдержать задержку перед действием.
   * @returns Результат операции.
   */
  protected override async performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    try {
      return await super.performAction(name, operation, delayBefore);
    } catch (error) {
      if (error instanceof MethodTimeoutError)
        throw new MethodTimeoutError(`${error.message}: ${name}`, { cause: error });
      throw error;
    }
  }

  /**
   * Построитель адресов получателя кейса по номеру попытки.
   * @returns Функция построения адреса.
   */
  override get technicianEmailBuilder(): (attempt: number) => string {
    return data.buildRecipientEmail;
  }

  /**
   * Данные страницы "Fill in to complete the registration" получателя из Preconditions.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technicianForm(): { name: string; phone: string } {
    return data.recipientForm;
  }

  /**
   * Находит видимую ссылку Customers: в портале нового техника первой в DOM идёт скрытая ссылка
   * старой боковой панели, которая так и не становится видимой.
   * @returns Локатор ссылки.
   */
  override get customersLink(): Locator {
    return this.page.locator('a[href="/wp/customers"]:visible').first();
  }

  /**
   * Нажимает "Access now" в блоке TECHNICIAN, если вход привёл на выбор портала, и дожидается
   * портала получателя: после входа он грузится дольше обычного тайм-аута ожидания элемента.
   */
  override async openTechnicianPortal(): Promise<void> {
    if (new URL(this.page.url()).pathname.startsWith('/wp/onboarding')) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов появляются после неё.
      await this.waitFor(this.storeLinks.first());
      await this.click(this.technicianAccessNowButton);
    }
    await test.step(`Дождаться портала получателя [ссылка=${this.customersLink}]`, () =>
      this.customersLink.waitFor({ timeout: data.pageLoadTimeoutMs }));
  }

  /**
   * Находит строки таблицы папки Cal ID получателя.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице получателя.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Находит строки папки с указанным именем в таблице получателя.
   * @param name Имя папки.
   * @returns Локатор строк папки.
   */
  getFolderRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_folder_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Находит имя компании-владельца в столбце "Owner" строки профиля.
   * @param name Имя профиля.
   * @returns Локатор имени владельца.
   */
  getOwnerName(name: string): Locator {
    return this.getProfileRow(name).locator('app-ecu-profile-owner .overflow-ellipsis');
  }

  /**
   * Находит текст "Uses left: N" в столбце "Owner" строки профиля.
   * @param name Имя профиля.
   * @returns Локатор остатка uses.
   */
  getOwnerUsesLeft(name: string): Locator {
    return this.getProfileRow(name).locator('app-ecu-profile-owner .uses-left');
  }

  /**
   * Находит активную вкладку списка профилей ("PUBLIC (N)").
   * @returns Локатор активной вкладки.
   */
  get activeTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит заголовки пунктов левого дерева ECU Editor получателя (id вида main_menu_<id>_title).
   * @returns Локатор заголовков дерева мап.
   */
  get editorTreeTitles(): Locator {
    if (!this.editor) throw new Error('ECU Editor получателя не открыт');
    return this.editor.locator('[id^="main_menu_"][id$="_title"]');
  }

  /**
   * Preconditions получателя: подтверждённый техник "AA-900488 tech" авторизован в своей сессии.
   */
  async prepareRecipient(): Promise<void> {
    this.email = await this.selectTechnicianEmail();
    await this.openTechnicianPortal();
  }

  /**
   * Открывает корневую папку Cal ID на вкладке "PUBLIC (N)" и дожидается её списка.
   * @returns Профили и папки корневой папки Cal ID получателя.
   */
  async openCalIdRoot(): Promise<RecipientList> {
    const listed = this.page.waitForResponse(
      (response: Response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.pageLoadTimeoutMs },
    );
    await this.openRoute(data.routes.calIdRoot);
    const body =
      await test.step(`Дождаться списка папки получателя [путь=${data.api.list}]`, async () =>
        (await (await listed).json()) as RecipientList);
    await this.waitFor(this.activeTab);
    await this.waitFor(this.listRows.first());
    return body;
  }

  /**
   * Открывает профиль в ECU Editor: меню 3dot строки профиля → "Open in Editor" (новая вкладка).
   * @param name Имя профиля в корневой папке Cal ID получателя.
   */
  async openProfileInEditor(name: string): Promise<void> {
    const row = this.getProfileRow(name);
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon').first());
    const opened = this.page.context().waitForEvent('page', { timeout: data.pageLoadTimeoutMs });
    opened.catch(() => undefined);
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: buildExactText(data.menu.openInEditor) }),
    );
    this.editor = await test.step(`Дождаться вкладки ECU Editor [профиль=${name}]`, () => opened);
    await test.step(`Дождаться дерева мап ECU Editor [профиль=${name}]`, async () => {
      await this.editorTreeTitles.first().waitFor({
        state: 'attached',
        timeout: data.pageLoadTimeoutMs,
      });
    });
  }

  /**
   * Читает идентификаторы мап левого дерева ECU Editor: конечные пункты без вложенных групп.
   * @returns Идентификаторы мап из id вида main_menu_<id>_title.
   */
  async readEditorMapIds(): Promise<number[]> {
    const titles = this.editorTreeTitles;
    return test.step(`Прочитать мапы левого дерева редактора [локатор=${titles}]`, () =>
      titles.evaluateAll((elements) =>
        elements
          .map((element) => /^main_menu_(\d+)_title$/.exec(element.id)?.[1])
          .filter((id): id is string => !!id && !document.getElementById(`main_menu_${id}_groups`))
          .map(Number),
      ));
  }

  /**
   * Закрывает вкладку ECU Editor получателя, если она открыта.
   */
  async closeEditor(): Promise<void> {
    const editor = this.editor;
    if (!editor) return;
    await test.step(`Закрыть вкладку ECU Editor [получатель=${data.recipientForm.name}]`, () =>
      editor.close());
    this.editor = undefined;
  }
}
