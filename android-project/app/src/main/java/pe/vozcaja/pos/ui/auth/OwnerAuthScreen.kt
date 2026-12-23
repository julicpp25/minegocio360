package pe.vozcaja.pos.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.repository.GoogleAccountPicker

@Composable
fun OwnerAuthScreen(
    viewModel: AuthViewModel,
    onBack: () -> Unit,
    onSuccess: (Store) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val picker = remember(context) { GoogleAccountPicker(context) }
    val state by viewModel.uiState.collectAsState()

    var mode by remember { mutableIntStateOf(0) } // 0 = Registrar, 1 = Iniciar sesión
    var storeName by remember { mutableStateOf("") }
    var whatsapp by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TextButton(onClick = onBack) { Text("Volver") }

        Text(
            text = "Cuenta de dueño",
            style = MaterialTheme.typography.headlineSmall
        )

        TabRow(selectedTabIndex = mode) {
            Tab(selected = mode == 0, onClick = { mode = 0 }, text = { Text("Registrar tienda") })
            Tab(selected = mode == 1, onClick = { mode = 1 }, text = { Text("Ya tengo tienda") })
        }

        OutlinedButton(
            onClick = {
                scope.launch {
                    picker.pickAccount().onSuccess { acc ->
                        viewModel.onGoogleAccountPicked(acc.idToken, acc.email)
                    }
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(state.selectedGoogleEmail ?: "Elegir cuenta Google del celular")
        }

        if (mode == 0) {
            Text(
                text = "Cupo gratuito de prueba: ${state.trialCount} / ${state.trialCap} tiendas",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            OutlinedTextField(
                value = storeName,
                onValueChange = { storeName = it },
                label = { Text("Nombre de la tienda") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = whatsapp,
                onValueChange = { whatsapp = it },
                label = { Text("WhatsApp (ej. 994112233)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
        }

        OutlinedTextField(
            value = pin,
            onValueChange = { if (it.length <= 6 && it.all(Char::isDigit)) pin = it },
            label = { Text("PIN de negocio (4 a 6 dígitos)") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        state.errorMessage?.let { error ->
            Text(text = error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }

        Spacer(modifier = Modifier.height(6.dp))

        Row(modifier = Modifier.fillMaxWidth()) {
            Button(
                enabled = !state.loading && state.selectedGoogleEmail != null && pin.length in 4..6,
                onClick = {
                    if (mode == 0) {
                        viewModel.registerOwnerStore(storeName, whatsapp, pin, onSuccess)
                    } else {
                        viewModel.loginOwner(pin, onSuccess)
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Text(if (mode == 0) "Crear tienda y generar código" else "Entrar a mi tienda")
            }
        }
    }
}
