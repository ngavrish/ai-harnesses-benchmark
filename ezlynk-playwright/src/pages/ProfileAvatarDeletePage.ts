import { test } from '@playwright/test';
import { PROFILE_AVATAR_DELETE as data } from '../testdata/profileAvatarDelete.js';
import { PROFILE_AVATAR_UPLOAD as uploadData } from '../testdata/profileAvatarUpload.js';
import { ProfileAvatarUploadPage, type AvatarFile } from './ProfileAvatarUploadPage.js';

type ProfileAvatarDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/profileAvatarDeleteFixtures.js').test>[2]
>[0];

/** Наблюдаемое состояние после удаления: фото в строке "Profile image" сразу и после повторного открытия экрана. */
type DeletedAvatarState = {
  profileImageShown: boolean;
  profileImageShownAfterReopen: boolean;
  headerAvatarFileAfterReopen: string | null;
};

/** Экран "Login Information" техника с загруженным фото: удаление фото крестиком в его углу. */
export class ProfileAvatarDeletePage extends ProfileAvatarUploadPage {
  protected override readonly avatarFile: AvatarFile = data.avatarFile;

  /**
   * Выполняет Preconditions: вход техником A, "Login info", загружено фото из "AA-901015 avatar.png".
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    await this.selectAvatarFile();
    await this.saveAvatar();
    await this.waitFor(this.profileImage);
    await test.step(`Дождаться фото профиля в шапке [файл=${this.avatarFile.name}]`, async () => {
      // Шапка берёт фото из данных пользователя после сохранения; если их перезагрузка оборвалась,
      // фото появляется после перезагрузки страницы.
      const isShown = await this.headerAvatarImage
        .waitFor({ timeout: uploadData.saveTimeoutMs })
        .then(() => true)
        .catch(() => false);
      if (!isShown) {
        await this.page.reload({ timeout: uploadData.saveTimeoutMs });
        await this.headerAvatarImage.waitFor({ timeout: uploadData.saveTimeoutMs });
      }
      const file = await this.readHeaderAvatarFile();
      if (file !== this.avatarFile.name) throw new Error(`Аватар в шапке: ${String(file)}`);
    });
  }

  /**
   * Шаг 1: наводит курсор на фото профиля и дожидается крестика в его углу.
   */
  async hoverProfileImage(): Promise<void> {
    await this.hover(this.profileImageContainer);
    await this.waitFor(this.deleteImageIcon);
  }

  /**
   * Шаг 2: нажимает крестик в углу фото и дожидается ответа на сохранение пользователя.
   */
  async clickDeleteImageIcon(): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.url().includes(uploadData.saveUserPath) && response.request().method() === 'POST',
      { timeout: uploadData.saveTimeoutMs },
    );
    await this.click(this.deleteImageIcon);
    await test.step(`Дождаться ответа на удаление фото [запрос=${uploadData.saveUserPath}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Удаление фото: HTTP ${response.status()}`);
      this.avatarSubmitted = false;
    });
  }

  /**
   * Читает состояние аватара после удаления: строка "Profile image" сразу, затем строка и шапка
   * после повторного открытия "Login Information".
   * @returns Видно ли фото профиля и имя файла аватара в шапке после повторного открытия.
   */
  async readDeletedAvatarState(): Promise<DeletedAvatarState> {
    await this.waitFor(this.profileImageContainer, 'detached');
    const profileImageShown = (await this.profileImageContainer.count()) > 0;
    await this.loadLoginInfoAgain();
    return {
      profileImageShown,
      profileImageShownAfterReopen: (await this.profileImageContainer.count()) > 0,
      headerAvatarFileAfterReopen: await this.readHeaderAvatarFile(),
    };
  }

  /**
   * Сценарий AA-901015-001: наведение на фото профиля и крестик в его углу удаляют аватар.
   * @param fixtures Экран "Login Information" с загруженным фото и текст ожидаемого результата 2.1.
   */
  static async checkAvatarDeleted({
    profileAvatarDeletePage: page,
    expectedResult,
  }: ProfileAvatarDeleteFixtures): Promise<void> {
    // Шаг 1: навести курсор на фото профиля.
    await page.hoverProfileImage();
    // Шаг 2: нажать крестик в его углу.
    await page.clickDeleteImageIcon();
    // 2.1: аватар удалён.
    const state = await page.readDeletedAvatarState();
    await page.checkDeepEqual(
      state,
      {
        profileImageShown: false,
        profileImageShownAfterReopen: false,
        headerAvatarFileAfterReopen: null,
      },
      '2.1 Фото в строке "Profile image" и аватар в меню пользователя удалены',
      expectedResult,
    );
  }
}
