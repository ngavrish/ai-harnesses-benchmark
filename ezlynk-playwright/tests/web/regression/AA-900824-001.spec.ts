import { EmployeeUserInformationPage } from '../../../src/pages/EmployeeUserInformationPage.js';
import { EMPLOYEE_USER_INFORMATION } from '../../../src/testdata/employeeUserInformation.js';
import { test } from '../../../src/testdata/employeeUserInformationFixtures.js';

/**
 * AA-900824-001. После заполнения формы "USER INFORMATION" валидными значениями эмплои работает в AA
 * с ограниченным набором функций.
 * Шаги: 1 — ввод "AA900824", "Employee", "+12025550124" в "First name", "Last name", "Phone" ("Contact phone");
 * 2 — "Save".
 * Expected results:
 * 2.1 открывается портал AA в аккаунте эмплои; доступен ограниченный набор функций
 * (нет пунктов техника "Configurations", "Sharing To Techs", "Technician App Information", "Manage Employees").
 * Preconditions (фикстура): эмплои техника A (при отсутствии приглашается через "INVITE EMPLOYEE"
 * и принимает приглашение по письму), вход эмплои, открыто окно "USER INFORMATION".
 * Cleanup (фикстура): исходные значения полей окна "USER INFORMATION" сохраняются обратно.
 */
test(
  EMPLOYEE_USER_INFORMATION.title,
  EMPLOYEE_USER_INFORMATION.metadata,
  EmployeeUserInformationPage.checkUserInformationSave,
);
