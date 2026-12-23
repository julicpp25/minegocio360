package pe.vozcaja.pos.ui.admin

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.vozcaja.pos.data.model.LicensePlan
import pe.vozcaja.pos.data.model.LicenseStatus
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.repository.FirestoreRepository

@Composable
fun AdminDashboardScreen(
    repository: FirestoreRepository = remember { FirestoreRepository() },
    onBack: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var isSuperAdmin by remember { mutableStateOf<Boolean?>(null) }
    var filterPlan by remember { mutableStateOf<String?>(LicensePlan.FREE_TRIAL) }
    val stores by repository.observeAllStores(filterPlan).collectAsState(initial = emptyList())

    LaunchedEffect(Unit) {
        isSuperAdmin = repository.isCurrentUserSuperAdmin()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Panel administrativo", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            TextButton(onClick = onBack) { Text("Cerrar") }
        }

        if (isSuperAdmin == false) {
            Text(
                text = "Acceso restringido. Tu UID no figura en admins/{uid} con role: superadmin.",
                color = MaterialTheme.colorScheme.error
            )
            return
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { filterPlan = null }) { Text("Todas") }
            OutlinedButton(onClick = { filterPlan = LicensePlan.FREE_TRIAL }) { Text("free_trial") }
            OutlinedButton(onClick = { filterPlan = LicensePlan.FREE }) { Text("free") }
        }

        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(stores, key = { it.id }) { store: Store ->
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text("${store.name} · ${store.code}", fontWeight = FontWeight.SemiBold)
                    Text(
                        text = "${store.ownerEmail} · ${store.licensePlan} · ${store.licenseStatus}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                        Button(onClick = {
                            val nextStatus = if (store.licenseStatus == LicenseStatus.ACTIVE) LicenseStatus.SUSPENDED else LicenseStatus.ACTIVE
                            scope.launch {
                                repository.updateStoreLicense(
                                    storeId = store.id,
                                    licenseStatus = nextStatus,
                                    licensePlan = store.licensePlan,
                                    isAdminBlocked = nextStatus != LicenseStatus.ACTIVE
                                )
                            }
                        }) {
                            Text(if (store.licenseStatus == LicenseStatus.ACTIVE) "Suspender" else "Activar")
                        }
                        OutlinedButton(onClick = {
                            scope.launch { repository.deleteStoreAndRevokeAccess(store) }
                        }) {
                            Text("Eliminar")
                        }
                    }
                    HorizontalDivider(modifier = Modifier.padding(top = 10.dp))
                }
            }
        }
    }
}
