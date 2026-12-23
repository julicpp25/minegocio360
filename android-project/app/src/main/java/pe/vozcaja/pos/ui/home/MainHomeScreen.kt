package pe.vozcaja.pos.ui.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.QrCode2
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import pe.vozcaja.pos.data.model.Shift
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.ui.admin.AdminDashboardScreen
import pe.vozcaja.pos.ui.catalog.CatalogCleanupScreen
import pe.vozcaja.pos.ui.pos.ShiftPosScreen
import pe.vozcaja.pos.ui.store.MyStoreScreen

@Composable
fun MainHomeScreen(
    store: Store?,
    shift: Shift?,
    isOwner: Boolean,
    isSuperAdmin: Boolean,
    onLogout: () -> Unit
) {
    var selectedTab by remember { mutableIntStateOf(0) }

    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(
                    selected = selectedTab == 0,
                    onClick = { selectedTab = 0 },
                    icon = { Icon(Icons.Default.Mic, contentDescription = "Caja") },
                    label = { Text("Caja") }
                )
                NavigationBarItem(
                    selected = selectedTab == 1,
                    onClick = { selectedTab = 1 },
                    icon = { Icon(Icons.Default.QrCode2, contentDescription = "Catálogo") },
                    label = { Text("Catálogo") }
                )
                if (isOwner) {
                    NavigationBarItem(
                        selected = selectedTab == 2,
                        onClick = { selectedTab = 2 },
                        icon = { Icon(Icons.Default.Storefront, contentDescription = "Mi tienda") },
                        label = { Text("Mi tienda") }
                    )
                }
                if (isSuperAdmin) {
                    NavigationBarItem(
                        selected = selectedTab == 3,
                        onClick = { selectedTab = 3 },
                        icon = { Icon(Icons.Default.AdminPanelSettings, contentDescription = "Super Admin") },
                        label = { Text("Super Admin") }
                    )
                }
            }
        }
    ) { innerPadding ->
        Box(modifier = Modifier.padding(innerPadding)) {
            when (selectedTab) {
                0 -> ShiftPosScreen(
                    store = store,
                    shift = shift,
                    onOpenCatalog = { selectedTab = 1 },
                    onLogout = onLogout
                )
                1 -> CatalogCleanupScreen(
                    storeId = store?.id.orEmpty(),
                    onBack = { selectedTab = 0 }
                )
                2 -> MyStoreScreen(
                    store = store,
                    onLogout = onLogout
                )
                3 -> AdminDashboardScreen(
                    onBack = { selectedTab = 0 }
                )
            }
        }
    }
}
