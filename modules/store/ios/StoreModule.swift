import ExpoModulesCore
import StoreKit
import UIKit

/**
 The App Store, with StoreKit 2, for Wellstead Plus. A purchase carries the account's store token, so Apple's record of it
 names the account. Nothing here decides who has Plus: the app hands each transaction's id to the server, which asks
 Apple about it itself, so a transaction is passed on whether or not it verified here.
 */
public class StoreModule: Module {
  /// Purchases made away from the paywall, passed on from when JavaScript first listens.
  private var watching: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("Store")

    Events("onTransaction")

    OnStartObserving("onTransaction") {
      self.watch()
    }

    OnStopObserving("onTransaction") {
      self.watching?.cancel()
      self.watching = nil
    }

    OnDestroy {
      self.watching?.cancel()
    }

    AsyncFunction("products") { (ids: [String]) async throws -> [[String: Any]] in
      try await Product.products(for: ids).map(describe)
    }

    AsyncFunction("purchase") { (id: String, token: String) async throws -> [String: Any] in
      guard let account = UUID(uuidString: token) else { throw BadTokenException() }
      guard let product = try await Product.products(for: [id]).first else { throw NoProductException() }
      switch try await buy(product, for: account) {
      case .success(let result):
        let transaction = result.unsafePayloadValue
        return ["status": "purchased", "id": String(transaction.id), "productId": transaction.productID]
      case .pending:
        return ["status": "pending"]
      case .userCancelled:
        return ["status": "cancelled"]
      @unknown default:
        return ["status": "cancelled"]
      }
    }

    AsyncFunction("finish") { (id: String) async in
      for await result in StoreKit.Transaction.unfinished {
        let transaction = result.unsafePayloadValue
        if String(transaction.id) == id { await transaction.finish() }
      }
    }

    AsyncFunction("entitlements") { () async -> [[String: Any]] in
      var found: [[String: Any]] = []
      for await result in StoreKit.Transaction.currentEntitlements {
        found.append(record(result.unsafePayloadValue))
      }
      return found
    }

    AsyncFunction("sync") { () async throws in
      try await AppStore.sync()
    }

    AsyncFunction("manage") { () async throws in
      try await showManageSubscriptions()
    }
  }

  /// Passes on each transaction left unfinished last time, then each that comes: renewals, another device's purchases,
  /// those someone approved later, and refunds.
  private func watch() {
    guard watching == nil else { return }
    watching = Task { [weak self] in
      for await result in StoreKit.Transaction.unfinished {
        self?.sendEvent("onTransaction", record(result.unsafePayloadValue))
      }
      for await result in StoreKit.Transaction.updates {
        self?.sendEvent("onTransaction", record(result.unsafePayloadValue))
      }
    }
  }
}

private func describe(_ product: Product) -> [String: Any] {
  let period = product.subscription?.subscriptionPeriod
  let yearly = period?.unit == .year && period?.value == 1
  return [
    "id": product.id,
    "displayPrice": product.displayPrice,
    "monthlyPrice": yearly ? (product.price / 12).formatted(product.priceFormatStyle) : NSNull(),
    "price": NSDecimalNumber(decimal: product.price).doubleValue,
  ]
}

private func record(_ transaction: StoreKit.Transaction) -> [String: Any] {
  ["id": String(transaction.id), "productId": transaction.productID]
}

/// The scene the App Store's sheets show over: the one in front.
@MainActor
private func activeScene() throws -> UIWindowScene {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  guard let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first else {
    throw NoSceneException()
  }
  return scene
}

@MainActor
private func buy(_ product: Product, for account: UUID) async throws -> Product.PurchaseResult {
  try await product.purchase(confirmIn: activeScene(), options: [.appAccountToken(account)])
}

@MainActor
private func showManageSubscriptions() async throws {
  try await AppStore.showManageSubscriptions(in: activeScene())
}

internal final class BadTokenException: Exception, @unchecked Sendable {
  override var reason: String { "The account's store token isn't a UUID" }
}

internal final class NoProductException: Exception, @unchecked Sendable {
  override var reason: String { "The App Store doesn't sell this product here" }
}

internal final class NoSceneException: Exception, @unchecked Sendable {
  override var reason: String { "There's no window for the App Store's sheet" }
}
