import type { AndroidFile } from '../../types/pos';

export const COMPOSE_SCREEN_FILES: AndroidFile[] = [
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/navigation/AppNavHost.kt',
    name: 'AppNavHost.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Navegación Compose simplificada: 2 caminos en inicio y acceso unificado a MainHomeScreen.',
    content: `package pe.vozcaja.pos.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import pe.vozcaja.pos.ui.auth.AuthViewModel
import pe.vozcaja.pos.ui.auth.EmployeeAuthScreen
import pe.vozcaja.pos.ui.auth.OwnerAuthScreen
import pe.vozcaja.pos.ui.auth.RoleSelectorScreen
import pe.vozcaja.pos.ui.home.MainHomeScreen
import pe.vozcaja.pos.ui.license.LicenseBlockedScreen

object Routes {
    const val ROLE_SELECTOR = "role_selector"
    const val OWNER_AUTH = "owner_auth"
    const val EMPLOYEE_AUTH = "employee_auth"
    const val LICENSE_BLOCKED = "license_blocked"
    const val MAIN_HOME = "main_home"
}

@Composable
fun AppNavHost(authViewModel: AuthViewModel = viewModel()) {
    val navController = rememberNavController()
    val state by authViewModel.uiState.collectAsState()

    // Si en tiempo real la licencia pasa a suspended/expired, bloqueamos la operación de ventas
    // (El Super Admin mantiene acceso a su pestaña para reactivar cualquier tienda)
    LaunchedEffect(state.activeStore?.licenseStatus, state.activeStore?.isAdminBlocked) {
        val store = state.activeStore ?: return@LaunchedEffect
        if (!store.canOperate && !state.isSuperAdmin) {
            navController.navigate(Routes.LICENSE_BLOCKED) {
                popUpTo(Routes.ROLE_SELECTOR) { inclusive = false }
            }
        }
    }

    NavHost(navController = navController, startDestination = Routes.ROLE_SELECTOR) {
        composable(Routes.ROLE_SELECTOR) {
            RoleSelectorScreen(
                onOwnerClick = { navController.navigate(Routes.OWNER_AUTH) },
                onEmployeeClick = { navController.navigate(Routes.EMPLOYEE_AUTH) }
            )
        }
        composable(Routes.OWNER_AUTH) {
            OwnerAuthScreen(
                viewModel = authViewModel,
                onBack = { navController.popBackStack() },
                onSuccess = { store ->
                    val dest = if (store.canOperate || state.isSuperAdmin) {
                        Routes.MAIN_HOME
                    } else {
                        Routes.LICENSE_BLOCKED
                    }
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
                    val dest = if (store.canOperate) Routes.MAIN_HOME else Routes.LICENSE_BLOCKED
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
        composable(Routes.MAIN_HOME) {
            MainHomeScreen(
                store = state.activeStore,
                shift = state.activeShift,
                isOwner = state.isOwnerSession,
                isSuperAdmin = state.isSuperAdmin,
                onLogout = {
                    authViewModel.clearSession()
                    navController.navigate(Routes.ROLE_SELECTOR) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/auth/AuthViewModel.kt',
    name: 'AuthViewModel.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'ViewModel de autenticación práctica Correo + PIN, Google opcional y rol Super Admin automático.',
    content: `package pe.vozcaja.pos.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import pe.vozcaja.pos.data.model.AppRoles
import pe.vozcaja.pos.data.model.Shift
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.repository.FirestoreRepository

data class AuthUiState(
    val loading: Boolean = false,
    val selectedGoogleEmail: String? = null,
    val trialCount: Int = 0,
    val trialCap: Int = 100,
    val supportWhatsapp: String = "51987654321",
    val activeStore: Store? = null,
    val activeShift: Shift? = null,
    val isOwnerSession: Boolean = false,
    val isSuperAdmin: Boolean = false,
    val errorMessage: String? = null,
    val infoMessage: String? = null
)

class AuthViewModel(
    private val repository: FirestoreRepository = FirestoreRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(AuthUiState())
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    private var storeObserverJob: Job? = null

    fun refreshTrialConfig() {
        viewModelScope.launch {
            runCatching { repository.getTrialConfig() }.onSuccess { config ->
                _uiState.update {
                    it.copy(
                        trialCount = config.registeredTrialCount,
                        trialCap = config.trialCap,
                        supportWhatsapp = config.supportWhatsapp
                    )
                }
            }
        }
    }

    fun onGoogleAccountPicked(idToken: String, email: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null, infoMessage = null) }
            repository.signInWithGoogleIdToken(idToken)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            loading = false,
                            selectedGoogleEmail = email,
                            infoMessage = "Cuenta Google vinculada: \$email"
                        )
                    }
                    refreshTrialConfig()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    fun onGooglePickerError(message: String) {
        _uiState.update { it.copy(errorMessage = null, infoMessage = message) }
    }

    fun registerOwnerStore(
        email: String,
        storeName: String,
        whatsapp: String,
        pin: String,
        onReady: (Store) -> Unit
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null, infoMessage = null) }
            repository.registerStoreWithEmailAndPin(email, storeName, whatsapp, pin)
                .onSuccess { store ->
                    val superAdmin = repository.isCurrentUserSuperAdmin(store.ownerEmail) ||
                        AppRoles.isSuperAdminEmail(store.ownerEmail)
                    _uiState.update {
                        it.copy(
                            loading = false,
                            activeStore = store,
                            activeShift = null,
                            isOwnerSession = true,
                            isSuperAdmin = superAdmin
                        )
                    }
                    watchLicense(store.id)
                    onReady(store)
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    fun loginOwner(email: String, pin: String, onReady: (Store) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null, infoMessage = null) }
            repository.loginOwnerWithEmailAndPin(email, pin)
                .onSuccess { store ->
                    val superAdmin = repository.isCurrentUserSuperAdmin(store.ownerEmail) ||
                        AppRoles.isSuperAdminEmail(store.ownerEmail)
                    _uiState.update {
                        it.copy(
                            loading = false,
                            activeStore = store,
                            activeShift = null,
                            isOwnerSession = true,
                            isSuperAdmin = superAdmin
                        )
                    }
                    watchLicense(store.id)
                    onReady(store)
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    fun loginEmployee(
        storeCode: String,
        employeeName: String,
        pin: String,
        onReady: (Store) -> Unit
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null, infoMessage = null) }
            repository.loginEmployeeAndOpenShift(storeCode, employeeName, pin)
                .onSuccess { (store, shift) ->
                    _uiState.update {
                        it.copy(
                            loading = false,
                            activeStore = store,
                            activeShift = if (store.canOperate) shift else null,
                            isOwnerSession = false,
                            isSuperAdmin = false
                        )
                    }
                    watchLicense(store.id)
                    onReady(store)
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    private fun watchLicense(storeId: String) {
        storeObserverJob?.cancel()
        storeObserverJob = viewModelScope.launch {
            repository.observeStore(storeId).collect { updated ->
                if (updated != null) {
                    _uiState.update { it.copy(activeStore = updated) }
                }
            }
        }
    }

    fun clearSession() {
        storeObserverJob?.cancel()
        _uiState.update {
            it.copy(
                activeStore = null,
                activeShift = null,
                isOwnerSession = false,
                isSuperAdmin = false,
                errorMessage = null,
                infoMessage = null
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/auth/RoleSelectorScreen.kt',
    name: 'RoleSelectorScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Pantalla inicial limpia con solo 2 caminos: Dueño / Mi tienda y Colaborador / Turno.',
    content: `package pe.vozcaja.pos.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun RoleSelectorScreen(
    onOwnerClick: () -> Unit,
    onEmployeeClick: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp, vertical = 48.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Column {
            Text(
                text = "VozCaja POS",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Registra tus ventas por voz, controla turnos y envía el cierre por WhatsApp.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(
                onClick = onOwnerClick,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp)
            ) {
                Text("Soy dueño / Mi tienda")
            }

            OutlinedButton(
                onClick = onEmployeeClick,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(54.dp)
            ) {
                Text("Soy colaborador / Entrar al turno")
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/auth/OwnerAuthScreen.kt',
    name: 'OwnerAuthScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Registro y login práctico con Correo + PIN (4-6 dígitos) + selector de Google opcional.',
    content: `package pe.vozcaja.pos.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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

    var mode by remember { mutableIntStateOf(0) } // 0 = Registrar, 1 = Ya tengo tienda
    var email by remember { mutableStateOf("") }
    var storeName by remember { mutableStateOf("") }
    var whatsapp by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        viewModel.refreshTrialConfig()
    }

    LaunchedEffect(state.selectedGoogleEmail) {
        val picked = state.selectedGoogleEmail
        if (!picked.isNullOrBlank()) {
            email = picked
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TextButton(onClick = onBack) { Text("Volver") }

        Text(
            text = "Cuenta de dueño",
            style = MaterialTheme.typography.headlineSmall
        )
        Text(
            text = "Ingresa tu correo y un PIN de 4 a 6 dígitos. Si entras con tu correo principal de administrador, verás la pestaña Super Admin dentro de la app.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        TabRow(selectedTabIndex = mode) {
            Tab(selected = mode == 0, onClick = { mode = 0 }, text = { Text("Registrar tienda") })
            Tab(selected = mode == 1, onClick = { mode = 1 }, text = { Text("Ya tengo tienda") })
        }

        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Tu correo (ej. tunegocio@gmail.com)") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        OutlinedButton(
            onClick = {
                scope.launch {
                    picker.pickAccount()
                        .onSuccess { acc -> viewModel.onGoogleAccountPicked(acc.idToken, acc.email) }
                        .onFailure { err -> viewModel.onGooglePickerError(err.message ?: "Usa Correo + PIN arriba.") }
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Elegir cuenta Google del celular (opcional)")
        }

        if (mode == 0) {
            Text(
                text = "Cupo gratuito de prueba: \${state.trialCount} / \${state.trialCap} tiendas",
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

        state.infoMessage?.let { info ->
            Text(text = info, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodySmall)
        }

        state.errorMessage?.let { error ->
            Text(text = error, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }

        Spacer(modifier = Modifier.height(6.dp))

        Button(
            enabled = !state.loading && email.contains("@") && pin.length in 4..6 &&
                (mode == 1 || storeName.trim().length >= 2),
            onClick = {
                if (mode == 0) {
                    viewModel.registerOwnerStore(email, storeName, whatsapp, pin, onSuccess)
                } else {
                    viewModel.loginOwner(email, pin, onSuccess)
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
        ) {
            Text(
                when {
                    state.loading -> "Ingresando..."
                    mode == 0 -> "Crear tienda y entrar"
                    else -> "Entrar a mi tienda"
                }
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/auth/EmployeeAuthScreen.kt',
    name: 'EmployeeAuthScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Inicio de turno de colaborador mediante codigoTienda, nombre y PIN hasheado.',
    content: `package pe.vozcaja.pos.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import pe.vozcaja.pos.data.model.Store

@Composable
fun EmployeeAuthScreen(
    viewModel: AuthViewModel,
    onBack: () -> Unit,
    onSuccess: (Store) -> Unit
) {
    val state by viewModel.uiState.collectAsState()
    var storeCode by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        TextButton(onClick = onBack) { Text("Volver") }

        Text(
            text = "Ingreso de colaborador",
            style = MaterialTheme.typography.headlineSmall
        )
        Text(
            text = "Al ingresar se registrará automáticamente tu hora de entrada.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        OutlinedTextField(
            value = storeCode,
            onValueChange = { storeCode = it.uppercase() },
            label = { Text("Código de tienda (ej. BDC-482K)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        OutlinedTextField(
            value = name,
            onValueChange = { name = it },
            label = { Text("Nombre del colaborador") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        OutlinedTextField(
            value = pin,
            onValueChange = { if (it.length <= 6 && it.all(Char::isDigit)) pin = it },
            label = { Text("PIN personal (4 a 6 dígitos)") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        state.errorMessage?.let {
            Text(text = it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }

        Button(
            enabled = !state.loading && storeCode.isNotBlank() && name.isNotBlank() && pin.length in 4..6,
            onClick = { viewModel.loginEmployee(storeCode, name, pin, onSuccess) },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
        ) {
            Text("Iniciar turno")
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/home/MainHomeScreen.kt',
    name: 'MainHomeScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Contenedor principal con barra inferior: Caja, Catálogo, Mi tienda y pestaña Super Admin solo para tu correo principal.',
    content: `package pe.vozcaja.pos.ui.home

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
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/store/MyStoreScreen.kt',
    name: 'MyStoreScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Panel propio del dueño: código de tienda, licencia y alta/revocación de colaboradores.',
    content: `package pe.vozcaja.pos.ui.store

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
            text = "Código para colaboradores: \${activeStore.code} · Plan: \${activeStore.licensePlan} (\${activeStore.licenseStatus})",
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
                            feedback = "Colaborador \${it.name} agregado con PIN protegido."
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
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/license/LicenseBlockedScreen.kt',
    name: 'LicenseBlockedScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Pantalla de bloqueo cuando la tienda está suspended o expired con contacto directo por WhatsApp.',
    content: `package pe.vozcaja.pos.ui.license

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import pe.vozcaja.pos.core.whatsapp.WhatsappShareHelper

@Composable
fun LicenseBlockedScreen(
    storeName: String,
    storeCode: String,
    licenseStatus: String,
    supportWhatsapp: String,
    onBackToLogin: () -> Unit
) {
    val context = LocalContext.current
    val label = if (licenseStatus == "expired") "expirada" else "suspendida"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = "Operación bloqueada",
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.error
        )
        Text(
            text = "La licencia de \$storeName (\$storeCode) se encuentra \$label. El registro de ventas está pausado hasta reactivarla.",
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.padding(top = 12.dp, bottom = 24.dp)
        )

        Button(
            onClick = {
                val msg = "Hola, necesito reactivar la licencia de mi tienda \$storeName (\$storeCode)."
                WhatsappShareHelper.openWhatsappChat(context, supportWhatsapp, msg)
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp)
        ) {
            Text("Contactar soporte por WhatsApp")
        }

        TextButton(
            onClick = onBackToLogin,
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 8.dp)
        ) {
            Text("Volver al inicio")
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/pos/ShiftPosScreen.kt',
    name: 'ShiftPosScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Fase 1: Dictado por voz (SpeechRecognizer), listado del turno y cierre con resumen por WhatsApp.',
    content: `package pe.vozcaja.pos.ui.pos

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
            statusMessage = "No se detectó el monto. Prueba: \\"buzo, ochenta soles\\"."
            return
        }
        val activeStore = store ?: return
        val activeShift = shift ?: Shift(id = "owner_shift", employeeId = activeStore.ownerUid, employeeName = "Dueño")
        localSales.add(0, Sale(rawVoiceText = parsed.rawText, itemName = parsed.itemName, amount = parsed.amount, employeeName = activeShift.employeeName, shiftId = activeShift.id))
        voiceDraft = ""
        statusMessage = "Registrado: \${parsed.itemName} — S/ \${"%.2f".format(parsed.amount)}"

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
                Text("Turno: \${shift?.employeeName ?: "Dueño"} · \${store?.code.orEmpty()}", style = MaterialTheme.typography.bodySmall)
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
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/catalog/CatalogCleanupScreen.kt',
    name: 'CatalogCleanupScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Fase 2: Orden asíncrono de productos más vendidos para asignar código de barras/QR.',
    content: `package pe.vozcaja.pos.ui.catalog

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
                            feedback = "Ítem guardado con código \$barcode."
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
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/admin/AdminDashboardScreen.kt',
    name: 'AdminDashboardScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Pestaña Super Admin integrada dentro de la cuenta principal: lista tiendas, filtra free_trial, activa/suspende y elimina.',
    content: `package pe.vozcaja.pos.ui.admin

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
    var filterPlan by remember { mutableStateOf<String?>(null) }
    val stores by repository.observeAllStores(filterPlan).collectAsState(initial = emptyList())

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column {
                Text("Super Admin", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("\${stores.size} tiendas visibles", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onBack) { Text("Ir a Caja") }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { filterPlan = null }) { Text("Todas") }
            OutlinedButton(onClick = { filterPlan = LicensePlan.FREE_TRIAL }) { Text("free_trial") }
            OutlinedButton(onClick = { filterPlan = LicensePlan.FREE }) { Text("free") }
        }

        if (stores.isEmpty()) {
            Text(
                text = "Aún no hay tiendas registradas con este filtro.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 16.dp)
            )
        }

        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(stores, key = { it.id }) { store: Store ->
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text("\${store.name} · \${store.code}", fontWeight = FontWeight.SemiBold)
                    Text(
                        text = "\${store.ownerEmail} · \${store.licensePlan} · \${store.licenseStatus}",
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
`,
  },
];
