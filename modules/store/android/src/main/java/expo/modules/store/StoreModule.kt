package expo.modules.store

import android.content.Intent
import android.net.Uri
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClient.ProductType
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.NumberFormat
import java.util.Currency
import kotlin.coroutines.resume
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

private const val TRANSACTION = "onTransaction"

/**
 * Google Play Billing, for Wellstead Plus: the twin of `ios/StoreModule.swift`, function for function. A purchase
 * carries the account's store token as its obfuscated account id, so Google's record of it names the account. Nothing
 * here decides who has Plus: the app hands each purchase's token to the server, which asks Google about it itself.
 * Google keeps the same purchase through every renewal, so where StoreKit finishes a transaction this acknowledges the
 * purchase, which Google needs within three days or it refunds it; the server acknowledges it too, once it has it.
 */
class StoreModule : Module(), PurchasesUpdatedListener {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val connecting = Mutex()
  private var client: BillingClient? = null

  /** The paywall's purchase, waiting for Google Play's answer. */
  @Volatile private var buying: CompletableDeferred<Pair<BillingResult, List<Purchase>>>? = null

  /** Manage Subscription, waiting for the person to come back from Google Play. */
  @Volatile private var managing: CompletableDeferred<Unit>? = null

  @Volatile private var observing = false

  override fun definition() = ModuleDefinition {
    Name("Store")

    Events(TRANSACTION)

    OnStartObserving(TRANSACTION) {
      observing = true
      passOnUnfinished()
    }

    OnStopObserving(TRANSACTION) { observing = false }

    // Back from Google Play, or any time the app comes to the front: a purchase completed meanwhile is passed on.
    OnActivityEntersForeground {
      managing?.complete(Unit)
      managing = null
      if (observing) passOnUnfinished()
    }

    OnDestroy {
      client?.endConnection()
      client = null
    }

    AsyncFunction("products") Coroutine { ids: List<String> ->
      productDetails(ids).mapNotNull(::describe)
    }

    AsyncFunction("purchase") Coroutine { id: String, token: String ->
      val details = productDetails(listOf(id)).firstOrNull() ?: throw NoProductException()
      val plan = basePlan(details) ?: throw NoProductException()
      val params = BillingFlowParams.newBuilder()
        .setProductDetailsParamsList(
          listOf(
            BillingFlowParams.ProductDetailsParams.newBuilder()
              .setProductDetails(details)
              .setOfferToken(plan.offerToken)
              .build(),
          ),
        )
        .setObfuscatedAccountId(token)
        .build()
      val answer = CompletableDeferred<Pair<BillingResult, List<Purchase>>>()
      buying?.cancel()
      buying = answer
      val billing = ready()
      val launched = withContext(Dispatchers.Main) { billing.launchBillingFlow(appContext.throwingActivity, params) }
      val (result, purchases) =
        if (launched.responseCode == BillingResponseCode.OK) {
          answer.await()
        } else {
          buying = null
          launched to emptyList()
        }
      outcome(result, purchases, id)
    }

    // Never fails: one not acknowledged now is passed on again the next time the app comes to the front.
    AsyncFunction("finish") Coroutine { id: String ->
      try {
        val purchase = owned().firstOrNull { it.purchaseToken == id }
        if (purchase != null && !purchase.isAcknowledged) acknowledge(id)
      } catch (_: Exception) {
      }
    }

    AsyncFunction("entitlements") Coroutine { ->
      owned().map(::record)
    }

    // Google Play's purchases are always current.
    AsyncFunction("sync") { }

    AsyncFunction("manage") Coroutine { product: String? ->
      val page = Uri.parse("https://play.google.com/store/account/subscriptions").buildUpon()
        .apply { if (product != null) appendQueryParameter("sku", product) }
        .appendQueryParameter("package", context.packageName)
        .build()
      val back = CompletableDeferred<Unit>()
      managing?.complete(Unit)
      managing = back
      withContext(Dispatchers.Main) {
        appContext.throwingActivity.startActivity(Intent(Intent.ACTION_VIEW, page))
      }
      back.await()
    }
  }

  /** Google Play's answer to the paywall's purchase, or to one made away from it: renewed elsewhere, or approved. */
  override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
    val waiting = buying
    if (waiting != null) {
      buying = null
      waiting.complete(result to purchases.orEmpty())
      return
    }
    if (result.responseCode == BillingResponseCode.OK && observing) {
      purchases.orEmpty().filter(::unfinished).forEach { sendEvent(TRANSACTION, record(it)) }
    }
  }

  /** Passes on each purchase not yet acknowledged, as StoreKit passes on unfinished transactions at launch. */
  private fun passOnUnfinished() {
    appContext.backgroundCoroutineScope.launch {
      try {
        owned().filter(::unfinished).forEach { sendEvent(TRANSACTION, record(it)) }
      } catch (_: Exception) {
        // Google Play can't be reached: next time.
      }
    }
  }

  private suspend fun outcome(result: BillingResult, purchases: List<Purchase>, id: String): Map<String, Any?> =
    when (result.responseCode) {
      BillingResponseCode.OK -> {
        val purchase = purchases.firstOrNull { it.sells(id) }
        when (purchase?.purchaseState) {
          Purchase.PurchaseState.PURCHASED -> bought(purchase, id)
          Purchase.PurchaseState.PENDING -> mapOf("status" to "pending")
          else -> mapOf("status" to "cancelled")
        }
      }
      BillingResponseCode.USER_CANCELED -> mapOf("status" to "cancelled")
      // This Google Account pays for it already, perhaps for another Wellstead account: the server says which.
      BillingResponseCode.ITEM_ALREADY_OWNED ->
        owned().firstOrNull { it.sells(id) }?.let { bought(it, id) } ?: throw BillingException(result)
      else -> throw BillingException(result)
    }

  private fun bought(purchase: Purchase, id: String): Map<String, Any?> =
    mapOf("status" to "purchased", "id" to purchase.purchaseToken, "productId" to id)

  /** The client, connected. Google Play Billing connects again by itself when a call finds it disconnected. */
  private suspend fun ready(): BillingClient = connecting.withLock {
    val billing = client ?: BillingClient.newBuilder(context)
      .setListener(this)
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .enableAutoServiceReconnection()
      .build()
      .also { client = it }
    if (billing.isReady) return@withLock billing
    val result = suspendCancellableCoroutine { continuation ->
      billing.startConnection(
        object : BillingClientStateListener {
          override fun onBillingSetupFinished(result: BillingResult) {
            if (continuation.isActive) continuation.resume(result)
          }

          override fun onBillingServiceDisconnected() {}
        },
      )
    }
    if (result.responseCode != BillingResponseCode.OK) throw BillingException(result)
    billing
  }

  private suspend fun productDetails(ids: List<String>): List<ProductDetails> {
    val billing = ready()
    val params = QueryProductDetailsParams.newBuilder()
      .setProductList(
        ids.map { QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(ProductType.SUBS).build() },
      )
      .build()
    return suspendCancellableCoroutine { continuation ->
      billing.queryProductDetailsAsync(params) { result, found ->
        if (!continuation.isActive) return@queryProductDetailsAsync
        if (result.responseCode == BillingResponseCode.OK) {
          continuation.resume(found.productDetailsList)
        } else {
          continuation.resumeWith(Result.failure(BillingException(result)))
        }
      }
    }
  }

  /** The subscriptions this Google Account pays for now, bought or waiting for payment. */
  private suspend fun owned(): List<Purchase> {
    val billing = ready()
    val params = QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build()
    val purchases = suspendCancellableCoroutine { continuation ->
      billing.queryPurchasesAsync(params) { result, found ->
        if (!continuation.isActive) return@queryPurchasesAsync
        if (result.responseCode == BillingResponseCode.OK) {
          continuation.resume(found)
        } else {
          continuation.resumeWith(Result.failure(BillingException(result)))
        }
      }
    }
    return purchases.filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }
  }

  private suspend fun acknowledge(token: String) {
    val billing = ready()
    val params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build()
    val result = suspendCancellableCoroutine { continuation ->
      billing.acknowledgePurchase(params) { result -> if (continuation.isActive) continuation.resume(result) }
    }
    if (result.responseCode != BillingResponseCode.OK) throw BillingException(result)
  }
}

/** The base plan, which is what's sold: there are no offers. */
private fun basePlan(details: ProductDetails): ProductDetails.SubscriptionOfferDetails? =
  details.subscriptionOfferDetails?.firstOrNull { it.offerId == null }

/** A product as `StoreProduct` has it, from its base plan's price. */
private fun describe(details: ProductDetails): Map<String, Any?>? {
  val phase = basePlan(details)?.pricingPhases?.pricingPhaseList?.lastOrNull() ?: return null
  val yearly = phase.billingPeriod == "P1Y"
  return mapOf(
    "id" to details.productId,
    "displayPrice" to phase.formattedPrice,
    "monthlyPrice" to if (yearly) money(phase.priceAmountMicros / 12, phase.priceCurrencyCode) else null,
    "price" to phase.priceAmountMicros / 1_000_000.0,
  )
}

/** An amount in the store's currency, written as this phone writes money. */
private fun money(micros: Long, currency: String): String =
  NumberFormat.getCurrencyInstance().apply { this.currency = Currency.getInstance(currency) }.format(micros / 1_000_000.0)

private fun Purchase.sells(id: String) = productsList.any { it.productId == id }

private fun unfinished(purchase: Purchase) =
  purchase.purchaseState == Purchase.PurchaseState.PURCHASED && !purchase.isAcknowledged

private fun record(purchase: Purchase): Map<String, Any?> =
  mapOf("id" to purchase.purchaseToken, "productId" to purchase.productsList.firstOrNull()?.productId)

internal class NoProductException : CodedException("Google Play doesn't sell this product here")

internal class BillingException(result: BillingResult) :
  CodedException("Google Play Billing failed: ${result.responseCode} ${result.debugMessage}")
