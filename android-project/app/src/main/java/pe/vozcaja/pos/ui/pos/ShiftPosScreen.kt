package pe.vozcaja.pos.ui.pos

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.vozcaja.pos.core.voice.VoiceSaleParser
import pe.vozcaja.pos.core.whatsapp.WhatsappShareHelper
import pe.vozcaja.pos.data.model.Sale
import pe.vozcaja.pos.data.model.Shift
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.repository.FirestoreRepository
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun ShiftPosScreen(
    store: Store?,
    shift: Shift?,
    repository: FirestoreRepository = remember { FirestoreRepository() },
    onOpenCatalog: () -> Unit,
    onLogout: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var voiceDraft by remember { mutableStateOf("") }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    val localSales = remember { mutableStateListOf<Sale>() }
    val total = localSales.sumOf { it.amount }

    fun saveParsedText(raw: String) {
        val parsed = VoiceSaleParser.parse(raw)
        if (parsed == null) {
            statusMessage = "No se detectó el monto. Prueba: \"buzo, ochenta soles\"."
            return
        }
        val activeStore = store ?: return
        val activeShift = shift ?: Shift(id = "owner_shift", employeeId = activeStore.ownerUid, employeeName = "Dueño")
        localSales.add(0, Sale(rawVoiceText = parsed.rawText, itemName = parsed.itemName, amount = parsed.amount, employeeName = activeShift.employeeName, shiftId = activeShift.id))
        voiceDraft = ""
        statusMessage = "Registrado: ${parsed.itemName} — S/ ${"%.2f".format(parsed.amount)}"

        scope.launch {
            repository.recordVoiceSale(
                storeId = activeStore.id,
                shiftId = activeShift.id,
                employeeId = activeShift.employeeId,
                employeeName = activeShift.employeeName,
                rawVoiceText = parsed.rawText,
                itemName = parsed.itemName,
                amount = parsed.amount
            )
        }
    }

    val voiceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val heard = matches?.firstOrNull().orEmpty()
            if (heard.isNotBlank()) saveParsedText(heard)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column {
                Text(store?.name ?: "Mi tienda", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Turno: ${shift?.employeeName ?: "Dueño"} · ${store?.code.orEmpty()}", style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = onOpenCatalog) { Text("Catálogo QR") }
        }

        Text(
            text = String.format(Locale("es", "PE"), "S/ %.2f", total),
            style = MaterialTheme.typography.displaySmall,
            fontWeight = FontWeight.Bold
        )

        OutlinedTextField(
            value = voiceDraft,
            onValueChange = { voiceDraft = it },
            label = { Text("Dictado rápido (ej. buzo, ochenta soles)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
                onClick = {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-PE")
                        putExtra(RecognizerIntent.EXTRA_PROMPT, "Di producto y precio en soles")
                    }
                    voiceLauncher.launch(intent)
                },
                modifier = Modifier
                    .weight(1f)
                    .height(50.dp)
            ) {
                Text("Dictar venta")
            }

            OutlinedButton(
                onClick = { saveParsedText(voiceDraft) },
                enabled = voiceDraft.isNotBlank(),
                modifier = Modifier.height(50.dp)
            ) {
                Text("Guardar")
            }
        }

        statusMessage?.let { Text(it, style = MaterialTheme.typography.bodySmall) }

        HorizontalDivider()

        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(localSales) { sale ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Column {
                        Text(sale.itemName, fontWeight = FontWeight.Medium)
                        Text(sale.rawVoiceText, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text(String.format(Locale("es", "PE"), "S/ %.2f", sale.amount), fontWeight = FontWeight.SemiBold)
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
                onClick = {
                    val activeStore = store ?: return@Button
                    val now = SimpleDateFormat("HH:mm", Locale("es", "PE")).format(Date())
                    val text = WhatsappShareHelper.buildShiftSummaryText(
                        storeName = activeStore.name,
                        storeCode = activeStore.code,
                        employeeName = shift?.employeeName ?: "Dueño",
                        openedTime = "Inicio",
                        closedTime = now,
                        saleCount = localSales.size,
                        totalSales = total
                    )
                    scope.launch {
                        shift?.id?.let { repository.closeShift(activeStore.id, it, sentWhatsapp = true) }
                    }
                    WhatsappShareHelper.openWhatsappChat(context, activeStore.whatsapp, text)
                },
                modifier = Modifier.weight(1f)
            ) {
                Text("Cerrar y enviar WhatsApp")
            }
            OutlinedButton(onClick = onLogout) {
                Text("Salir")
            }
        }
    }
}
