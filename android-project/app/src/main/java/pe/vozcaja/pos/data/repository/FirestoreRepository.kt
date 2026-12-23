package pe.vozcaja.pos.data.repository

import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await
import pe.vozcaja.pos.core.security.PinHasher
import pe.vozcaja.pos.data.model.AppRoles
import pe.vozcaja.pos.data.model.CatalogItem
import pe.vozcaja.pos.data.model.Employee
import pe.vozcaja.pos.data.model.LicensePlan
import pe.vozcaja.pos.data.model.LicenseStatus
import pe.vozcaja.pos.data.model.Sale
import pe.vozcaja.pos.data.model.Shift
import pe.vozcaja.pos.data.model.Store
import pe.vozcaja.pos.data.model.TrialConfig
import java.text.Normalizer
import java.util.Locale
import kotlin.random.Random

class FirestoreRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
    private val auth: FirebaseAuth = FirebaseAuth.getInstance()
) {
    private val storesRef = db.collection("stores")
    private val storeCodesRef = db.collection("storeCodes")
    private val trialConfigRef = db.collection("config").document("trial")
    private val adminsRef = db.collection("admins")

    private fun isUsingPlaceholderFirebase(): Boolean {
        val projectId = runCatching { db.app.options.projectId }.getOrNull().orEmpty()
        return projectId.isBlank() || projectId == "vozcaja-pos-demo"
    }

    suspend fun signInWithGoogleIdToken(idToken: String): Result<String> = runCatching {
        val credential = GoogleAuthProvider.getCredential(idToken, null)
        val result = auth.signInWithCredential(credential).await()
        result.user?.uid ?: error("No se pudo autenticar la cuenta de Google.")
    }

    suspend fun isCurrentUserSuperAdmin(emailHint: String? = null): Boolean {
        val currentEmail = emailHint ?: auth.currentUser?.email
        if (AppRoles.isSuperAdminEmail(currentEmail)) return true
        val uid = auth.currentUser?.uid ?: return false
        if (isUsingPlaceholderFirebase()) return false
        return runCatching {
            val snap = adminsRef.document(uid).get().await()
            snap.exists() && snap.getString("role") == "superadmin"
        }.getOrDefault(false)
    }

    /**
     * Registro práctico por Correo + PIN (o con sesión Google ya activa).
     * Si Firebase aún usa el placeholder de compilación, devuelve una tienda de prueba local
     * para poder probar la app en el celular sin bloqueos.
     */
    suspend fun registerStoreWithEmailAndPin(
        emailRaw: String,
        name: String,
        whatsapp: String,
        plainPin: String
    ): Result<Store> = runCatching {
        val email = emailRaw.trim().lowercase(Locale.US)
        require(email.contains("@") && email.contains(".")) { "Ingresa un correo válido." }
        require(name.trim().length >= 2) { "Ingresa el nombre de tu tienda." }
        require(PinHasher.isValidPinFormat(plainPin)) { "El PIN debe tener entre 4 y 6 dígitos." }

        if (isUsingPlaceholderFirebase()) {
            return@runCatching LocalDemoMemory.registerStore(email, name.trim(), whatsapp.trim(), plainPin)
        }

        val currentUser = auth.currentUser
        val uid = if (currentUser != null && currentUser.email.equals(email, ignoreCase = true)) {
            currentUser.uid
        } else {
            val authPass = PinHasher.deriveAuthPassword(email, plainPin)
            val created = auth.createUserWithEmailAndPassword(email, authPass).await()
            created.user?.uid ?: error("No se pudo crear la cuenta.")
        }

        val pinHash = PinHasher.hashPin(plainPin)
        val storeCode = generateUniqueStoreCode(name)
        val storeDocRef = storesRef.document()
        val codeDocRef = storeCodesRef.document(storeCode)
        val now = Timestamp.now()

        db.runTransaction { tx ->
            val trialSnap = tx.get(trialConfigRef)
            val trialCap = (trialSnap.getLong("trialCap") ?: 100L).toInt()
            val currentCount = (trialSnap.getLong("registeredTrialCount") ?: 0L).toInt()
            if (currentCount >= trialCap) {
                throw IllegalStateException("Se alcanzó el límite de $trialCap tiendas de prueba.")
            }

            if (tx.get(codeDocRef).exists()) {
                throw IllegalStateException("Código de tienda en uso, reintenta.")
            }

            val payload = hashMapOf(
                "code" to storeCode,
                "name" to name.trim(),
                "ownerUid" to uid,
                "ownerEmail" to email,
                "whatsapp" to whatsapp.trim(),
                "pinHash" to pinHash,
                "licenseStatus" to LicenseStatus.ACTIVE,
                "licensePlan" to LicensePlan.FREE_TRIAL,
                "isAdminBlocked" to false,
                "createdAt" to now,
                "updatedAt" to now
            )

            tx.set(storeDocRef, payload)
            tx.set(codeDocRef, mapOf("storeId" to storeDocRef.id, "active" to true))
            if (trialSnap.exists()) {
                tx.update(
                    trialConfigRef,
                    mapOf("registeredTrialCount" to currentCount + 1, "updatedAt" to now)
                )
            }
        }.await()

        Store(
            id = storeDocRef.id,
            code = storeCode,
            name = name.trim(),
            ownerUid = uid,
            ownerEmail = email,
            whatsapp = whatsapp.trim(),
            pinHash = pinHash,
            licenseStatus = LicenseStatus.ACTIVE,
            licensePlan = LicensePlan.FREE_TRIAL,
            isAdminBlocked = false,
            createdAt = now,
            updatedAt = now
        )
    }

    suspend fun loginOwnerWithEmailAndPin(emailRaw: String, plainPin: String): Result<Store> = runCatching {
        val email = emailRaw.trim().lowercase(Locale.US)
        require(email.contains("@")) { "Ingresa un correo válido." }
        require(PinHasher.isValidPinFormat(plainPin)) { "El PIN debe tener entre 4 y 6 dígitos." }

        if (isUsingPlaceholderFirebase()) {
            return@runCatching LocalDemoMemory.loginOwner(email, plainPin)
        }

        val currentUser = auth.currentUser
        val uid = if (currentUser != null && currentUser.email.equals(email, ignoreCase = true)) {
            currentUser.uid
        } else {
            val authPass = PinHasher.deriveAuthPassword(email, plainPin)
            val signIn = auth.signInWithEmailAndPassword(email, authPass).await()
            signIn.user?.uid ?: error("No se pudo iniciar sesión.")
        }

        val query = storesRef.whereEqualTo("ownerUid", uid).limit(1).get().await()
        val doc = query.documents.firstOrNull()
            ?: error("No hay una tienda registrada con $email.")
        val store = doc.toObject(Store::class.java)?.copy(id = doc.id)
            ?: error("Error al leer los datos de la tienda.")

        if (!PinHasher.verifyPin(plainPin, store.pinHash)) {
            throw SecurityException("PIN de negocio incorrecto.")
        }
        store
    }

    suspend fun registerStore(
        name: String,
        whatsapp: String,
        plainPin: String
    ): Result<Store> {
        val email = auth.currentUser?.email ?: error("Selecciona una cuenta o ingresa tu correo.")
        return registerStoreWithEmailAndPin(email, name, whatsapp, plainPin)
    }

    suspend fun loginOwnerWithPin(plainPin: String): Result<Store> {
        val email = auth.currentUser?.email ?: error("Ingresa tu correo o elige tu cuenta Google.")
        return loginOwnerWithEmailAndPin(email, plainPin)
    }

    /**
     * Valida al colaborador por codigoTienda + nombre + PIN (hash PBKDF2) y abre su turno.
     */
    suspend fun loginEmployeeAndOpenShift(
        storeCodeRaw: String,
        employeeName: String,
        plainPin: String
    ): Result<Pair<Store, Shift>> = runCatching {
        if (isUsingPlaceholderFirebase()) {
            return@runCatching LocalDemoMemory.loginEmployee(storeCodeRaw, employeeName, plainPin)
        }
        val storeCode = storeCodeRaw.trim().uppercase(Locale.US)
        val codeSnap = storeCodesRef.document(storeCode).get().await()
        val storeId = codeSnap.getString("storeId")
            ?: error("Código de tienda no encontrado.")

        val storeSnap = storesRef.document(storeId).get().await()
        val store = storeSnap.toObject(Store::class.java)?.copy(id = storeSnap.id)
            ?: error("No se pudo cargar la tienda.")

        if (!store.canOperate) {
            return@runCatching Pair(store, Shift())
        }

        val empQuery = storesRef.document(storeId)
            .collection("employees")
            .whereEqualTo("active", true)
            .get()
            .await()

        val matchedDoc = empQuery.documents.firstOrNull { d ->
            d.getString("name")?.equals(employeeName.trim(), ignoreCase = true) == true
        } ?: error("Colaborador no encontrado o deshabilitado.")

        val employee = matchedDoc.toObject(Employee::class.java)?.copy(id = matchedDoc.id)
            ?: error("Error al leer el colaborador.")

        if (!PinHasher.verifyPin(plainPin, employee.pinHash)) {
            throw SecurityException("PIN de colaborador incorrecto.")
        }

        val shiftRef = storesRef.document(storeId).collection("shifts").document()
        val now = Timestamp.now()
        val shift = Shift(
            id = shiftRef.id,
            employeeId = employee.id,
            employeeName = employee.name,
            openedAt = now,
            closedAt = null,
            totalSales = 0.0,
            saleCount = 0,
            sentWhatsapp = false
        )
        shiftRef.set(shift).await()
        Pair(store, shift)
    }

    fun observeStore(storeId: String): Flow<Store?> = callbackFlow {
        val reg = storesRef.document(storeId).addSnapshotListener { snap, _ ->
            val store = snap?.toObject(Store::class.java)?.copy(id = snap.id)
            trySend(store)
        }
        awaitClose { reg.remove() }
    }

    suspend fun recordVoiceSale(
        storeId: String,
        shiftId: String,
        employeeId: String,
        employeeName: String,
        rawVoiceText: String,
        itemName: String,
        amount: Double
    ): Result<Unit> = runCatching {
        if (isUsingPlaceholderFirebase()) {
            return@runCatching
        }
        val saleRef = storesRef.document(storeId).collection("sales").document()
        val shiftRef = storesRef.document(storeId).collection("shifts").document(shiftId)
        val now = Timestamp.now()

        db.runBatch { batch ->
            batch.set(
                saleRef,
                mapOf(
                    "rawVoiceText" to rawVoiceText,
                    "itemName" to itemName,
                    "amount" to amount,
                    "employeeId" to employeeId,
                    "employeeName" to employeeName,
                    "shiftId" to shiftId,
                    "barcode" to null,
                    "createdAt" to now
                )
            )
            batch.update(
                shiftRef,
                mapOf(
                    "totalSales" to FieldValue.increment(amount),
                    "saleCount" to FieldValue.increment(1)
                )
            )
        }.await()
    }

    suspend fun closeShift(storeId: String, shiftId: String, sentWhatsapp: Boolean): Result<Unit> =
        runCatching {
            if (isUsingPlaceholderFirebase()) return@runCatching
            storesRef.document(storeId).collection("shifts").document(shiftId)
                .update(
                    mapOf(
                        "closedAt" to Timestamp.now(),
                        "sentWhatsapp" to sentWhatsapp
                    )
                ).await()
        }

    fun observeShiftSales(storeId: String, shiftId: String): Flow<List<Sale>> = callbackFlow {
        val reg = storesRef.document(storeId).collection("sales")
            .whereEqualTo("shiftId", shiftId)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(100)
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents?.mapNotNull { it.toObject(Sale::class.java)?.copy(id = it.id) }.orEmpty()
                trySend(list)
            }
        awaitClose { reg.remove() }
    }

    // ------------------------------------------------------------------
    // Fase 2: Asignar código de barras/QR a ítems frecuentes
    // ------------------------------------------------------------------
    suspend fun assignBarcodeToItem(
        storeId: String,
        itemName: String,
        barcode: String,
        referencePrice: Double,
        saleIds: List<String>
    ): Result<Unit> = runCatching {
        val normalizedKey = Normalizer.normalize(itemName.trim().lowercase(Locale("es", "PE")), Normalizer.Form.NFD)
            .replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
        val catalogRef = storesRef.document(storeId).collection("catalog").document(normalizedKey.replace(" ", "_"))
        val now = Timestamp.now()

        db.runBatch { batch ->
            batch.set(
                catalogRef,
                mapOf(
                    "name" to itemName.trim(),
                    "normalizedKey" to normalizedKey,
                    "barcode" to barcode.trim(),
                    "referencePrice" to referencePrice,
                    "updatedAt" to now
                )
            )
            saleIds.forEach { saleId ->
                val saleRef = storesRef.document(storeId).collection("sales").document(saleId)
                batch.update(saleRef, mapOf("barcode" to barcode.trim(), "itemName" to itemName.trim()))
            }
        }.await()
    }

    // ------------------------------------------------------------------
    // Colaboradores (pestaña Mi tienda)
    // ------------------------------------------------------------------
    fun observeEmployees(storeId: String): Flow<List<Employee>> = callbackFlow {
        if (isUsingPlaceholderFirebase()) {
            trySend(LocalDemoMemory.getEmployees(storeId))
            awaitClose {}
            return@callbackFlow
        }
        val reg = storesRef.document(storeId).collection("employees")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .addSnapshotListener { snap, _ ->
                val list = snap?.documents?.mapNotNull { it.toObject(Employee::class.java)?.copy(id = it.id) }.orEmpty()
                trySend(list)
            }
        awaitClose { reg.remove() }
    }

    suspend fun addEmployee(storeId: String, name: String, plainPin: String): Result<Employee> = runCatching {
        require(name.trim().length >= 2) { "Ingresa el nombre del colaborador." }
        require(PinHasher.isValidPinFormat(plainPin)) { "El PIN debe tener entre 4 y 6 dígitos." }
        val pinHash = PinHasher.hashPin(plainPin)
        val now = Timestamp.now()

        if (isUsingPlaceholderFirebase()) {
            return@runCatching LocalDemoMemory.addEmployee(storeId, name.trim(), pinHash)
        }

        val ref = storesRef.document(storeId).collection("employees").document()
        val emp = Employee(id = ref.id, name = name.trim(), pinHash = pinHash, active = true, createdAt = now)
        ref.set(
            mapOf(
                "name" to emp.name,
                "pinHash" to emp.pinHash,
                "active" to true,
                "createdAt" to now
            )
        ).await()
        emp
    }

    suspend fun setEmployeeActive(storeId: String, employeeId: String, active: Boolean): Result<Unit> = runCatching {
        if (isUsingPlaceholderFirebase()) {
            LocalDemoMemory.setEmployeeActive(storeId, employeeId, active)
            return@runCatching
        }
        storesRef.document(storeId).collection("employees").document(employeeId)
            .update("active", active).await()
    }

    // ------------------------------------------------------------------
    // Panel Super Admin (visible dentro de la app para SUPER_ADMIN_EMAIL / admins/{uid})
    // ------------------------------------------------------------------
    fun observeAllStores(filterPlan: String? = null): Flow<List<Store>> = callbackFlow {
        if (isUsingPlaceholderFirebase()) {
            trySend(LocalDemoMemory.listStores(filterPlan))
            awaitClose {}
            return@callbackFlow
        }
        var query: Query = storesRef.orderBy("createdAt", Query.Direction.DESCENDING).limit(200)
        if (!filterPlan.isNullOrBlank()) {
            query = storesRef.whereEqualTo("licensePlan", filterPlan)
                .orderBy("createdAt", Query.Direction.DESCENDING)
                .limit(200)
        }
        val reg = query.addSnapshotListener { snap, _ ->
            val stores = snap?.documents?.mapNotNull { it.toObject(Store::class.java)?.copy(id = it.id) }.orEmpty()
            trySend(stores)
        }
        awaitClose { reg.remove() }
    }

    suspend fun getTrialConfig(): TrialConfig {
        if (isUsingPlaceholderFirebase()) {
            return TrialConfig(trialCap = 100, registeredTrialCount = LocalDemoMemory.listStores("free_trial").size)
        }
        val snap = trialConfigRef.get().await()
        return TrialConfig(
            trialCap = (snap.getLong("trialCap") ?: 100L).toInt(),
            registeredTrialCount = (snap.getLong("registeredTrialCount") ?: 0L).toInt(),
            supportWhatsapp = snap.getString("supportWhatsapp") ?: "51987654321"
        )
    }

    suspend fun updateStoreLicense(
        storeId: String,
        licenseStatus: String,
        licensePlan: String,
        isAdminBlocked: Boolean
    ): Result<Unit> = runCatching {
        if (isUsingPlaceholderFirebase()) {
            LocalDemoMemory.updateStoreLicense(storeId, licenseStatus, licensePlan, isAdminBlocked)
            return@runCatching
        }
        storesRef.document(storeId).update(
            mapOf(
                "licenseStatus" to licenseStatus,
                "licensePlan" to licensePlan,
                "isAdminBlocked" to isAdminBlocked,
                "updatedAt" to Timestamp.now()
            )
        ).await()
    }

    suspend fun deleteStoreAndRevokeAccess(store: Store): Result<Unit> = runCatching {
        if (isUsingPlaceholderFirebase()) {
            LocalDemoMemory.deleteStore(store.id)
            return@runCatching
        }
        db.runBatch { batch ->
            batch.delete(storeCodesRef.document(store.code))
            batch.delete(storesRef.document(store.id))
        }.await()
    }

    private suspend fun generateUniqueStoreCode(storeName: String): String {
        val prefix = Normalizer.normalize(storeName, Normalizer.Form.NFD)
            .replace(Regex("[^A-Za-z]"), "")
            .uppercase(Locale.US)
            .take(3)
            .padEnd(3, 'X')
        val digits = "23456789"
        val letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"

        repeat(20) {
            val code = "$prefix-" +
                (1..3).map { digits[Random.nextInt(digits.length)] }.joinToString("") +
                letters[Random.nextInt(letters.length)]
            if (!storeCodesRef.document(code).get().await().exists()) {
                return code
            }
        }
        return "$prefix-${(System.currentTimeMillis() % 9999).toString().padStart(4, '0')}"
    }
}

/**
 * Respaldo en memoria solo cuando el APK aún compila con google-services.json placeholder.
 * Permite probar registro, tienda, ventas y pestaña Super Admin en el celular al instante.
 */
object LocalDemoMemory {
    private val stores = mutableListOf<Store>()
    private val employees = mutableMapOf<String, MutableList<Employee>>()

    fun registerStore(email: String, name: String, whatsapp: String, pin: String): Store {
        val existing = stores.firstOrNull { it.ownerEmail.equals(email, ignoreCase = true) }
        if (existing != null) {
            error("Ya existe una tienda local con $email (${existing.code}). Usa \"Ya tengo tienda\".")
        }
        val prefix = name.filter { it.isLetter() }.uppercase(Locale.US).take(3).padEnd(3, 'X')
        val code = "$prefix-${(200..999).random()}A"
        val now = Timestamp.now()
        val store = Store(
            id = "local_${System.currentTimeMillis()}",
            code = code,
            name = name,
            ownerUid = "local_uid_${email.hashCode()}",
            ownerEmail = email,
            whatsapp = whatsapp.ifBlank { "51999999999" },
            pinHash = PinHasher.hashPin(pin),
            licenseStatus = LicenseStatus.ACTIVE,
            licensePlan = LicensePlan.FREE_TRIAL,
            isAdminBlocked = false,
            createdAt = now,
            updatedAt = now
        )
        stores.add(0, store)
        return store
    }

    fun loginOwner(email: String, pin: String): Store {
        val store = stores.firstOrNull { it.ownerEmail.equals(email, ignoreCase = true) }
            ?: error("Aún no creaste tu tienda en este dispositivo. Usa \"Registrar tienda\".")
        if (!PinHasher.verifyPin(pin, store.pinHash)) {
            throw SecurityException("PIN de negocio incorrecto.")
        }
        return store
    }

    fun listStores(filterPlan: String?): List<Store> =
        if (filterPlan.isNullOrBlank()) stores.toList() else stores.filter { it.licensePlan == filterPlan }

    fun updateStoreLicense(storeId: String, status: String, plan: String, blocked: Boolean) {
        val idx = stores.indexOfFirst { it.id == storeId }
        if (idx >= 0) {
            stores[idx] = stores[idx].copy(licenseStatus = status, licensePlan = plan, isAdminBlocked = blocked, updatedAt = Timestamp.now())
        }
    }

    fun deleteStore(storeId: String) {
        stores.removeAll { it.id == storeId }
        employees.remove(storeId)
    }

    fun getEmployees(storeId: String): List<Employee> = employees[storeId]?.toList().orEmpty()

    fun addEmployee(storeId: String, name: String, pinHash: String): Employee {
        val list = employees.getOrPut(storeId) { mutableListOf() }
        val emp = Employee(id = "emp_${System.currentTimeMillis()}", name = name, pinHash = pinHash, active = true, createdAt = Timestamp.now())
        list.add(0, emp)
        return emp
    }

    fun loginEmployee(storeCodeRaw: String, employeeName: String, plainPin: String): Pair<Store, Shift> {
        val store = stores.firstOrNull { it.code.equals(storeCodeRaw.trim(), ignoreCase = true) }
            ?: error("Código de tienda no encontrado en este dispositivo.")
        if (!store.canOperate) return Pair(store, Shift())
        val emp = employees[store.id]?.firstOrNull {
            it.active && it.name.equals(employeeName.trim(), ignoreCase = true)
        } ?: error("Colaborador no encontrado o deshabilitado.")
        if (!PinHasher.verifyPin(plainPin, emp.pinHash)) {
            throw SecurityException("PIN de colaborador incorrecto.")
        }
        val shift = Shift(
            id = "shift_${System.currentTimeMillis()}",
            employeeId = emp.id,
            employeeName = emp.name,
            openedAt = Timestamp.now()
        )
        return Pair(store, shift)
    }

    fun setEmployeeActive(storeId: String, empId: String, active: Boolean) {
        val list = employees[storeId] ?: return
        val idx = list.indexOfFirst { it.id == empId }
        if (idx >= 0) list[idx] = list[idx].copy(active = active)
    }
}
