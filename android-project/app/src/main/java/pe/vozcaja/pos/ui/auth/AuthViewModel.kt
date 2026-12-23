package pe.vozcaja.pos.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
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
    val errorMessage: String? = null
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
            _uiState.update { it.copy(loading = true, errorMessage = null) }
            repository.signInWithGoogleIdToken(idToken)
                .onSuccess {
                    _uiState.update { it.copy(loading = false, selectedGoogleEmail = email) }
                    refreshTrialConfig()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    fun registerOwnerStore(
        storeName: String,
        whatsapp: String,
        pin: String,
        onReady: (Store) -> Unit
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null) }
            repository.registerStore(storeName, whatsapp, pin)
                .onSuccess { store ->
                    _uiState.update { it.copy(loading = false, activeStore = store) }
                    watchLicense(store.id)
                    onReady(store)
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, errorMessage = err.message) }
                }
        }
    }

    fun loginOwner(pin: String, onReady: (Store) -> Unit) {
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, errorMessage = null) }
            repository.loginOwnerWithPin(pin)
                .onSuccess { store ->
                    _uiState.update { it.copy(loading = false, activeStore = store) }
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
            _uiState.update { it.copy(loading = true, errorMessage = null) }
            repository.loginEmployeeAndOpenShift(storeCode, employeeName, pin)
                .onSuccess { (store, shift) ->
                    _uiState.update {
                        it.copy(
                            loading = false,
                            activeStore = store,
                            activeShift = if (store.canOperate) shift else null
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
        _uiState.update { it.copy(activeStore = null, activeShift = null, errorMessage = null) }
    }
}
