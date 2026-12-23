import type { AndroidFile } from '../../types/pos';

export const CORE_AND_DATA_FILES: AndroidFile[] = [
  {
    path: 'app/src/main/java/pe/vozcaja/pos/VozCajaApp.kt',
    name: 'VozCajaApp.kt',
    language: 'kotlin',
    category: 'data',
    summary: 'Application que habilita persistencia offline persistente de Firestore.',
    content: `package pe.vozcaja.pos

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.PersistentCacheSettings
import com.google.firebase.firestore.firestoreSettings

class VozCajaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseApp.initializeApp(this)

        // Persistencia offline para bodegas con señal intermitente (100 MB de caché local)
        val settings = firestoreSettings {
            setLocalCacheSettings(
                PersistentCacheSettings.newBuilder()
                    .setSizeBytes(100L * 1024L * 1024L)
                    .build()
            )
        }
        FirebaseFirestore.getInstance().firestoreSettings = settings
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/MainActivity.kt',
    name: 'MainActivity.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Activity principal que monta Compose, temas Material 3 y AppNavHost.',
    content: `package pe.vozcaja.pos

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.material3.Surface
import pe.vozcaja.pos.ui.navigation.AppNavHost
import pe.vozcaja.pos.ui.theme.VozCajaTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            VozCajaTheme {
                Surface {
                    AppNavHost()
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/core/security/PinHasher.kt',
    name: 'PinHasher.kt',
    language: 'kotlin',
    category: 'security',
    summary: 'Hashing PBKDF2-SHA256 con sal aleatoria y verificación en tiempo constante. Nunca almacena PIN en texto plano.',
    content: `package pe.vozcaja.pos.core.security

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * Genera y verifica hashes PBKDF2WithHmacSHA256 con sal aleatoria de 16 bytes.
 * Formato persistido en Firestore:
 *   pbkdf2$<iteraciones>$<saltHex32chars>$<hashHex64chars>
 *
 * Nunca guardes ni loguees el PIN en texto plano.
 */
object PinHasher {
    private const val ALGORITHM = "PBKDF2WithHmacSHA256"
    private const val ITERATIONS = 100_000
    private const val KEY_LENGTH_BITS = 256
    private const val SALT_BYTES = 16
    private val PIN_REGEX = Regex("^\\\\d{4,6}$")

    fun isValidPinFormat(pin: String): Boolean = PIN_REGEX.matches(pin.trim())

    fun hashPin(pin: String): String {
        val clean = pin.trim()
        require(isValidPinFormat(clean)) { "El PIN debe contener entre 4 y 6 dígitos." }

        val salt = ByteArray(SALT_BYTES)
        SecureRandom().nextBytes(salt)
        val hash = derive(clean.toCharArray(), salt, ITERATIONS)
        return "pbkdf2\\$$ITERATIONS\\$\${salt.toHex()}\\$\${hash.toHex()}"
    }

    fun verifyPin(pin: String, storedHash: String): Boolean {
        val parts = storedHash.split("$")
        if (parts.size != 4 || parts[0] != "pbkdf2") return false
        val iterations = parts[1].toIntOrNull() ?: return false
        val salt = parts[2].hexToBytesOrNull() ?: return false
        val expected = parts[3].hexToBytesOrNull() ?: return false

        val computed = derive(pin.trim().toCharArray(), salt, iterations)
        // Comparación en tiempo constante contra timing attacks
        return MessageDigest.isEqual(computed, expected)
    }

    /**
     * Deriva una clave fuerte (>= 32 chars) para Firebase Auth (Correo + Contraseña)
     * a partir de un PIN de 4-6 dígitos sin guardar jamás el PIN en texto plano.
     */
    fun deriveAuthPassword(email: String, pin: String): String {
        val input = "vozcaja-auth-v1:\${email.trim().lowercase()}:\${pin.trim()}"
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.toHex()
    }

    private fun derive(chars: CharArray, salt: ByteArray, iterations: Int): ByteArray {
        val spec = PBEKeySpec(chars, salt, iterations, KEY_LENGTH_BITS)
        return try {
            SecretKeyFactory.getInstance(ALGORITHM).generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
    }

    private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

    private fun String.hexToBytesOrNull(): ByteArray? {
        if (length % 2 != 0) return null
        return runCatching {
            ByteArray(length / 2) { i -> substring(i * 2, i * 2 + 2).toInt(16).toByte() }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/core/voice/VoiceSaleParser.kt',
    name: 'VoiceSaleParser.kt',
    language: 'kotlin',
    category: 'data',
    summary: 'Parser en español que transforma "buzo, ochenta soles" en nombre de producto y monto en soles.',
    content: `package pe.vozcaja.pos.core.voice

import java.text.Normalizer
import java.util.Locale

data class ParsedSale(
    val rawText: String,
    val itemName: String,
    val amount: Double
)

object VoiceSaleParser {
    private val units = mapOf(
        "cero" to 0, "un" to 1, "uno" to 1, "una" to 1, "dos" to 2, "tres" to 3,
        "cuatro" to 4, "cinco" to 5, "seis" to 6, "siete" to 7, "ocho" to 8,
        "nueve" to 9, "diez" to 10, "once" to 11, "doce" to 12, "trece" to 13,
        "catorce" to 14, "quince" to 15, "dieciseis" to 16, "diecisiete" to 17,
        "dieciocho" to 18, "diecinueve" to 19, "veinte" to 20, "veintiuno" to 21,
        "veintidos" to 22, "veintitres" to 23, "veinticuatro" to 24, "veinticinco" to 25
    )

    private val tens = mapOf(
        "treinta" to 30, "cuarenta" to 40, "cincuenta" to 50,
        "sesenta" to 60, "setenta" to 70, "ochenta" to 80, "noventa" to 90
    )

    private val hundreds = mapOf(
        "cien" to 100, "ciento" to 100, "doscientos" to 200,
        "trescientos" to 300, "cuatrocientos" to 400, "quinientos" to 500
    )

    private val numericTailRegex = Regex("(?:s/\\\\.?\\\\s*)?(\\\\d+(?:[.,]\\\\d{1,2})?)\\\\s*(?:soles?|sol)?\\\\s*$", RegexOption.IGNORE_CASE)

    fun parse(rawInput: String): ParsedSale? {
        val cleaned = rawInput.trim().replace(Regex("\\\\s+"), " ")
        if (cleaned.isBlank()) return null

        // 1. Caso directo con número ("buzo 80", "gaseosa 12.50 soles")
        val numMatch = numericTailRegex.find(cleaned)
        if (numMatch != null) {
            val amount = numMatch.groupValues[1].replace(',', '.').toDoubleOrNull()
            if (amount != null && amount > 0) {
                val itemRaw = cleaned.substring(0, numMatch.range.first)
                    .trimEnd(',', ';', '-', ' ')
                    .ifBlank { "Venta rápida" }
                return ParsedSale(cleaned, itemRaw.capitalizeEs(), amount)
            }
        }

        // 2. Caso dictado por voz con coma ("buzo, ochenta soles")
        val parts = cleaned.split(",")
        if (parts.size >= 2) {
            val itemPart = parts.dropLast(1).joinToString(",").trim()
            val amountTokens = parts.last()
                .replace(Regex("soles?|sol", RegexOption.IGNORE_CASE), " ")
                .trim()
                .split(Regex("\\\\s+"))
            val amount = parseWordsWithCents(amountTokens)
            if (amount != null && amount > 0) {
                return ParsedSale(cleaned, itemPart.ifBlank { "Venta rápida" }.capitalizeEs(), amount)
            }
        }

        // 3. Caso sin coma ("dos polos sesenta soles")
        val stripped = cleaned.replace(Regex("\\\\b(soles?|sol)\\\\b", RegexOption.IGNORE_CASE), "").trim()
        val words = stripped.split(Regex("\\\\s+"))
        var startIdx = words.size
        for (i in words.indices.reversed()) {
            val token = words[i].normalizeToken()
            if (token in units || token in tens || token in hundreds || token == "y" || token == "con" || token == "mil") {
                startIdx = i
            } else {
                break
            }
        }
        if (startIdx < words.size) {
            val amount = parseWordsWithCents(words.subList(startIdx, words.size))
            if (amount != null && amount > 0) {
                val itemPart = words.subList(0, startIdx).joinToString(" ").trimEnd(',', ' ').ifBlank { "Venta rápida" }
                return ParsedSale(cleaned, itemPart.capitalizeEs(), amount)
            }
        }
        return null
    }

    private fun parseWordsWithCents(tokens: List<String>): Double? {
        val norm = tokens.map { it.normalizeToken() }
        val conIdx = norm.indexOf("con")
        if (conIdx != -1) {
            val major = parseIntegerTokens(norm.subList(0, conIdx)) ?: return null
            val minor = parseIntegerTokens(norm.subList(conIdx + 1, norm.size)) ?: 0
            return major + minor / 100.0
        }
        if (norm.size == 2 && norm[0] in units && norm[1] in tens) {
            return units[norm[0]]!! + tens[norm[1]]!! / 100.0
        }
        return parseIntegerTokens(norm)?.toDouble()
    }

    private fun parseIntegerTokens(tokens: List<String>): Int? {
        var total = 0
        var current = 0
        var matched = false
        for (t in tokens) {
            when {
                t == "y" -> continue
                t in hundreds -> { current += hundreds[t]!!; matched = true }
                t in tens -> { current += tens[t]!!; matched = true }
                t in units -> { current += units[t]!!; matched = true }
                t == "mil" -> { total += (if (current == 0) 1 else current) * 1000; current = 0; matched = true }
                else -> break
            }
        }
        return if (matched) total + current else null
    }

    private fun String.normalizeToken(): String {
        val nfd = Normalizer.normalize(this, Normalizer.Form.NFD)
        return nfd.replace(Regex("\\\\p{InCombiningDiacriticalMarks}+"), "").lowercase(Locale("es", "PE"))
    }

    private fun String.capitalizeEs(): String =
        replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale("es", "PE")) else it.toString() }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/core/whatsapp/WhatsappShareHelper.kt',
    name: 'WhatsappShareHelper.kt',
    language: 'kotlin',
    category: 'data',
    summary: 'Envía el cierre de turno por WhatsApp usando wa.me o Intent.ACTION_SEND como respaldo.',
    content: `package pe.vozcaja.pos.core.whatsapp

import android.content.Context
import android.content.Intent
import android.net.Uri
import java.net.URLEncoder
import java.util.Locale

object WhatsappShareHelper {

    fun buildShiftSummaryText(
        storeName: String,
        storeCode: String,
        employeeName: String,
        openedTime: String,
        closedTime: String,
        saleCount: Int,
        totalSales: Double
    ): String {
        val formattedTotal = String.format(Locale("es", "PE"), "S/ %.2f", totalSales)
        return buildString {
            appendLine("*Cierre de turno — \$storeName* (\$storeCode)")
            appendLine()
            appendLine("Colaborador: \$employeeName")
            appendLine("Horario: \$openedTime - \$closedTime")
            appendLine("Ventas registradas: \$saleCount")
            appendLine("Total acumulado: *\$formattedTotal*")
            appendLine()
            append("Enviado desde VozCaja POS")
        }
    }

    fun openWhatsappChat(context: Context, phone: String, message: String) {
        val cleanPhone = sanitizePhone(phone)
        val encoded = URLEncoder.encode(message, Charsets.UTF_8.name())
        val waUri = Uri.parse("https://wa.me/\$cleanPhone?text=\$encoded")
        val viewIntent = Intent(Intent.ACTION_VIEW, waUri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching {
            context.startActivity(viewIntent)
        }.onFailure {
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, message)
            }
            context.startActivity(Intent.createChooser(sendIntent, "Enviar resumen por WhatsApp"))
        }
    }

    private fun sanitizePhone(phone: String): String {
        val digits = phone.filter { it.isDigit() }
        return if (digits.length == 9 && digits.startsWith("9")) "51\$digits" else digits
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/data/model/PosModels.kt',
    name: 'PosModels.kt',
    language: 'kotlin',
    category: 'data',
    summary: 'Modelos Firestore exactos: Store, Employee, Shift, Sale, CatalogItem y TrialConfig.',
    content: `package pe.vozcaja.pos.data.model

import com.google.firebase.Timestamp

object LicenseStatus {
    const val ACTIVE = "active"
    const val SUSPENDED = "suspended"
    const val EXPIRED = "expired"
}

object LicensePlan {
    const val FREE_TRIAL = "free_trial"
    const val FREE = "free"
}

object AppRoles {
    const val SUPER_ADMIN_EMAIL = "juliocporrasp1985@gmail.com"

    fun isSuperAdminEmail(email: String?): Boolean =
        email?.trim()?.equals(SUPER_ADMIN_EMAIL, ignoreCase = true) == true
}

data class Store(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val ownerUid: String = "",
    val ownerEmail: String = "",
    val whatsapp: String = "",
    val pinHash: String = "",
    val licenseStatus: String = LicenseStatus.ACTIVE,
    val licensePlan: String = LicensePlan.FREE_TRIAL,
    val isAdminBlocked: Boolean = false,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val canOperate: Boolean
        get() = licenseStatus == LicenseStatus.ACTIVE && !isAdminBlocked
}

data class Employee(
    val id: String = "",
    val name: String = "",
    val pinHash: String = "",
    val active: Boolean = true,
    val createdAt: Timestamp? = null
)

data class Shift(
    val id: String = "",
    val employeeId: String = "",
    val employeeName: String = "",
    val openedAt: Timestamp? = null,
    val closedAt: Timestamp? = null,
    val totalSales: Double = 0.0,
    val saleCount: Int = 0,
    val sentWhatsapp: Boolean = false
)

data class Sale(
    val id: String = "",
    val rawVoiceText: String = "",
    val itemName: String = "",
    val amount: Double = 0.0,
    val employeeId: String = "",
    val employeeName: String = "",
    val shiftId: String = "",
    val barcode: String? = null,
    val createdAt: Timestamp? = null
)

data class CatalogItem(
    val id: String = "",
    val name: String = "",
    val normalizedKey: String = "",
    val barcode: String = "",
    val referencePrice: Double = 0.0,
    val salesCount: Int = 0,
    val totalRevenue: Double = 0.0,
    val updatedAt: Timestamp? = null
)

data class TrialConfig(
    val trialCap: Int = 100,
    val registeredTrialCount: Int = 0,
    val supportWhatsapp: String = "51987654321"
)
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/data/repository/GoogleAccountPicker.kt',
    name: 'GoogleAccountPicker.kt',
    language: 'kotlin',
    category: 'security',
    summary: 'Selector nativo de cuenta Google del dispositivo usando Android Credential Manager.',
    content: `package pe.vozcaja.pos.data.repository

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import pe.vozcaja.pos.BuildConfig

data class GoogleAccountResult(
    val idToken: String,
    val email: String,
    val displayName: String?
)

class GoogleAccountPicker(private val context: Context) {
    private val credentialManager = CredentialManager.create(context)

    suspend fun pickAccount(): Result<GoogleAccountResult> {
        return try {
            val googleIdOption = GetGoogleIdOption.Builder()
                .setServerClientId(BuildConfig.GOOGLE_WEB_CLIENT_ID)
                .setFilterByAuthorizedAccounts(false)
                .setAutoSelectEnabled(false)
                .build()

            val request = GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()

            val response = credentialManager.getCredential(
                request = request,
                context = context
            )

            val credential = response.credential
            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val googleCred = GoogleIdTokenCredential.createFrom(credential.data)
                Result.success(
                    GoogleAccountResult(
                        idToken = googleCred.idToken,
                        email = googleCred.id,
                        displayName = googleCred.displayName
                    )
                )
            } else {
                Result.failure(IllegalStateException("Credencial de Google no reconocida."))
            }
        } catch (cancel: GetCredentialCancellationException) {
            Result.failure(IllegalStateException("Selección de cuenta cancelada."))
        } catch (e: Exception) {
            Result.failure(
                IllegalStateException(
                    "Google Sign-In requiere SHA-1 y google-services.json real en Firebase. Usa Correo + PIN debajo para entrar al instante."
                )
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/data/repository/FirestoreRepository.kt',
    name: 'FirestoreRepository.kt',
    language: 'kotlin',
    category: 'data',
    summary: 'Repositorio principal: transacción atómica trialCap=100, código único de tienda, turnos, ventas, Fase 2 y Panel Admin.',
    content: `package pe.vozcaja.pos.data.repository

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
                throw IllegalStateException("Se alcanzó el límite de \$trialCap tiendas de prueba.")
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
            ?: error("No hay una tienda registrada con \$email.")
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
            .replace(Regex("\\\\p{InCombiningDiacriticalMarks}+"), "")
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
            val code = "\$prefix-" +
                (1..3).map { digits[Random.nextInt(digits.length)] }.joinToString("") +
                letters[Random.nextInt(letters.length)]
            if (!storeCodesRef.document(code).get().await().exists()) {
                return code
            }
        }
        return "\$prefix-\${(System.currentTimeMillis() % 9999).toString().padStart(4, '0')}"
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
            error("Ya existe una tienda local con \$email (\${existing.code}). Usa \\"Ya tengo tienda\\".")
        }
        val prefix = name.filter { it.isLetter() }.uppercase(Locale.US).take(3).padEnd(3, 'X')
        val code = "\$prefix-\${(200..999).random()}A"
        val now = Timestamp.now()
        val store = Store(
            id = "local_\${System.currentTimeMillis()}",
            code = code,
            name = name,
            ownerUid = "local_uid_\${email.hashCode()}",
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
            ?: error("Aún no creaste tu tienda en este dispositivo. Usa \\"Registrar tienda\\".")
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
        val emp = Employee(id = "emp_\${System.currentTimeMillis()}", name = name, pinHash = pinHash, active = true, createdAt = Timestamp.now())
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
            id = "shift_\${System.currentTimeMillis()}",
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
`,
  },
  {
    path: 'app/src/main/java/pe/vozcaja/pos/ui/theme/Theme.kt',
    name: 'Theme.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Paleta Material 3 clara de alto contraste para atención rápida en mostrador.',
    content: `package pe.vozcaja.pos.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val BrandEmerald = Color(0xFF0E7C5B)
val BrandEmeraldSoft = Color(0xFFECF7F3)
val SlateInk = Color(0xFF0F172A)
val SlateMuted = Color(0xFF526071)
val NeutralCanvas = Color(0xFFF5F6F8)
val Hairline = Color(0xFFE2E6EC)
val StatusDanger = Color(0xFFB91C1C)
val StatusWarning = Color(0xFFB45309)

private val LightColors = lightColorScheme(
    primary = BrandEmerald,
    onPrimary = Color.White,
    primaryContainer = BrandEmeraldSoft,
    onPrimaryContainer = BrandEmerald,
    background = NeutralCanvas,
    onBackground = SlateInk,
    surface = Color.White,
    onSurface = SlateInk,
    surfaceVariant = Color(0xFFEEF1F4),
    onSurfaceVariant = SlateMuted,
    outline = Hairline,
    error = StatusDanger
)

@Composable
fun VozCajaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        content = content
    )
}
`,
  },
];
