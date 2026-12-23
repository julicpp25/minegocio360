package pe.vozcaja.pos.ui.catalog

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.vozcaja.pos.data.repository.FirestoreRepository

@Composable
fun CatalogCleanupScreen(
    storeId: String,
    repository: FirestoreRepository = remember { FirestoreRepository() },
    onBack: () -> Unit
) {
    val scope = rememberCoroutineScope()
    var itemName by remember { mutableStateOf("") }
    var barcode by remember { mutableStateOf("") }
    var refPrice by remember { mutableStateOf("") }
    var feedback by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TextButton(onClick = onBack) { Text("Volver a caja") }

        Text(
            text = "Orden de catálogo (Fase 2)",
            style = MaterialTheme.typography.headlineSmall
        )
        Text(
            text = "Convierte ventas dictadas por voz en productos estructurados con código de barras o QR en tus ratos libres.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        OutlinedTextField(
            value = itemName,
            onValueChange = { itemName = it },
            label = { Text("Nombre estructurado (ej. Buzo algodón M)") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = barcode,
            onValueChange = { barcode = it },
            label = { Text("Código de barras o QR") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = refPrice,
            onValueChange = { refPrice = it },
            label = { Text("Precio referencial (S/)") },
            modifier = Modifier.fillMaxWidth()
        )

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Button(
                enabled = itemName.isNotBlank() && barcode.isNotBlank(),
                onClick = {
                    scope.launch {
                        repository.assignBarcodeToItem(
                            storeId = storeId,
                            itemName = itemName,
                            barcode = barcode,
                            referencePrice = refPrice.toDoubleOrNull() ?: 0.0,
                            saleIds = emptyList()
                        ).onSuccess {
                            feedback = "Ítem guardado con código $barcode."
                            itemName = ""
                            barcode = ""
                            refPrice = ""
                        }.onFailure {
                            feedback = it.message
                        }
                    }
                }
            ) {
                Text("Asignar código")
            }
        }

        feedback?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
    }
}
