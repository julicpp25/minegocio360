package pe.vozcaja.pos.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import pe.vozcaja.pos.ui.admin.AdminDashboardScreen
import pe.vozcaja.pos.ui.auth.AuthViewModel
import pe.vozcaja.pos.ui.auth.EmployeeAuthScreen
import pe.vozcaja.pos.ui.auth.OwnerAuthScreen
import pe.vozcaja.pos.ui.auth.RoleSelectorScreen
import pe.vozcaja.pos.ui.catalog.CatalogCleanupScreen
import pe.vozcaja.pos.ui.license.LicenseBlockedScreen
import pe.vozcaja.pos.ui.pos.ShiftPosScreen

object Routes {
    const val ROLE_SELECTOR = "role_selector"
    const val OWNER_AUTH = "owner_auth"
    const val EMPLOYEE_AUTH = "employee_auth"
    const val LICENSE_BLOCKED = "license_blocked"
    const val SHIFT_POS = "shift_pos"
    const val CATALOG_CLEANUP = "catalog_cleanup"
    const val ADMIN_PANEL = "admin_panel"
}

@Composable
fun AppNavHost(authViewModel: AuthViewModel = viewModel()) {
    val navController = rememberNavController()
    val state by authViewModel.uiState.collectAsState()

    // Si en tiempo real la licencia pasa a suspended/expired, bloqueamos la operación de ventas
    LaunchedEffect(state.activeStore?.licenseStatus, state.activeStore?.isAdminBlocked) {
        val store = state.activeStore ?: return@LaunchedEffect
        if (!store.canOperate) {
            navController.navigate(Routes.LICENSE_BLOCKED) {
                popUpTo(Routes.ROLE_SELECTOR) { inclusive = false }
            }
        }
    }

    NavHost(navController = navController, startDestination = Routes.ROLE_SELECTOR) {
        composable(Routes.ROLE_SELECTOR) {
            RoleSelectorScreen(
                onOwnerClick = { navController.navigate(Routes.OWNER_AUTH) },
                onEmployeeClick = { navController.navigate(Routes.EMPLOYEE_AUTH) },
                onAdminClick = { navController.navigate(Routes.ADMIN_PANEL) }
            )
        }
        composable(Routes.OWNER_AUTH) {
            OwnerAuthScreen(
                viewModel = authViewModel,
                onBack = { navController.popBackStack() },
                onSuccess = { store ->
                    val dest = if (store.canOperate) Routes.SHIFT_POS else Routes.LICENSE_BLOCKED
                    navController.navigate(dest) {
                        popUpTo(Routes.ROLE_SELECTOR) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.EMPLOYEE_AUTH) {
            EmployeeAuthScreen(
                viewModel = authViewModel,
                onBack = { navController.popBackStack() },
                onSuccess = { store ->
                    val dest = if (store.canOperate) Routes.SHIFT_POS else Routes.LICENSE_BLOCKED
                    navController.navigate(dest) {
                        popUpTo(Routes.ROLE_SELECTOR) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.LICENSE_BLOCKED) {
            val store = state.activeStore
            LicenseBlockedScreen(
                storeName = store?.name ?: "Tu tienda",
                storeCode = store?.code ?: "",
                licenseStatus = store?.licenseStatus ?: "suspended",
                supportWhatsapp = state.supportWhatsapp,
                onBackToLogin = {
                    authViewModel.clearSession()
                    navController.navigate(Routes.ROLE_SELECTOR) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.SHIFT_POS) {
            ShiftPosScreen(
                store = state.activeStore,
                shift = state.activeShift,
                onOpenCatalog = { navController.navigate(Routes.CATALOG_CLEANUP) },
                onLogout = {
                    authViewModel.clearSession()
                    navController.navigate(Routes.ROLE_SELECTOR) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.CATALOG_CLEANUP) {
            CatalogCleanupScreen(
                storeId = state.activeStore?.id.orEmpty(),
                onBack = { navController.popBackStack() }
            )
        }
        composable(Routes.ADMIN_PANEL) {
            AdminDashboardScreen(
                onBack = { navController.popBackStack() }
            )
        }
    }
}
