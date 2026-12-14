import { EmployeeSupportedVehiclesPage } from '../../../src/pages/EmployeeSupportedVehiclesPage.js';
import { EMPLOYEE_SUPPORTED_VEHICLES } from '../../../src/testdata/employeeSupportedVehicles.js';
import { test } from '../../../src/testdata/employeeSupportedVehiclesFixtures.js';

/**
 * AA-901115-001. Эмплои техника A открывает "Supported Vehicles" в боковом меню и просматривает таблицу
 * и вкладки "DIESEL VEHICLES", "GASOLINE VEHICLES", "OTHER VEHICLES".
 * Expected results:
 * 1.1 отображается список поддерживаемых машин;
 * 1.2 есть столбец "Model";
 * 1.3 есть столбец "Cal ID";
 * 1.4 есть группа столбцов "Tokens For 1 Lynk" с тремя планами;
 * 2.1 каждому типу машин соответствует отдельная вкладка.
 * Preconditions (фикстура): эмплои техника A (при отсутствии приглашается через "INVITE EMPLOYEE"
 * и принимает приглашение по письму), вход эмплои, стартовая страница "Customers".
 * Cleanup кейсом не требуется; фикстура удаляет письма-приглашения, если они отправлялись.
 */
test(
  EMPLOYEE_SUPPORTED_VEHICLES.title,
  EMPLOYEE_SUPPORTED_VEHICLES.metadata,
  EmployeeSupportedVehiclesPage.checkEmployeeSupportedVehicles,
);
