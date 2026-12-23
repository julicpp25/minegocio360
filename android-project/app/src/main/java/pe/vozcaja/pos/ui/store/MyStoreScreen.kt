package pe.vozcaja.pos.ui.store

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.repository.FirestoreRepository

@Composable
fun MyStoreScreen(
    store: Store?,
    repository: FirestoreRepository = remember { FirestoreRepository() },
    onLogout: () -> Unit
) {
    val activeStore = store ?: return
    val scope = rememberCoroutineScope()
    val employees by repository.observeEmployees(activeStore.id).collectAsState(initial = emptyList())

    var newEmpName by remember { mutableStateOf("") }
    var newEmpPin by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(activeStore.name, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text(
            text = "Código para colaboradores: ${activeStore.code} · Plan: ${activeStore.licensePlan} (${activeStore.licenseStatus})",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        HorizontalDivider()

        Text("Agregar colaborador", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            OutlinedTextField(
                value = newEmpName,
                onValueChange = { newEmpName = it },
                label = { Text("Nombre") },
                singleLine = true,
                modifier = Modifier.weight(1.2f)
            )
            OutlinedTextField(
                value = newEmpPin,
                onValueChange = { if (it.length <= 6 && it.all(Char::isDigit)) newEmpPin = it },
                label = { Text("PIN") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                singleLine = true,
                modifier = Modifier.weight(0.8f)
            )
        }
        Button(
            enabled = newEmpName.trim().length >= 2 && newEmpPin.length in 4..6,
            onClick = {
                scope.launch {
                    repository.addEmployee(activeStore.id, newEmpName, newEmpPin)
                        .onSuccess {
                            feedback = "Colaborador ${it.name} agregado con PIN protegido."
                            newEmpName = ""
                            newEmpPin = ""
                        }
                        .onFailure { feedback = it.message }
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Guardar colaborador")
        }

        feedback?.let { Text(it, style = MaterialTheme.typography.bodySmall) }

        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(employees, key = { it.id }) { emp ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column {
                        Text(emp.name, fontWeight = FontWeight.Medium)
                        Text(if (emp.active) "Habilitado" else "Revocado", style = MaterialTheme.typography.bodySmall)
                    }
                    OutlinedButton(onClick = {
                        scope.launch { repository.setEmployeeActive(activeStore.id, emp.id, !emp.active) }
                    }) {
                        Text(if (emp.active) "Revocar" else "Reactivar")
                    }
                }
                HorizontalDivider()
            }
        }

        OutlinedButton(onClick = onLogout, modifier = Modifier.fillMaxWidth()) {
            Text("Cerrar sesión")
        }
    }
}
