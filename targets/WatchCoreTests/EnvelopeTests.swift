import CryptoKit
import Foundation
import XCTest

@testable import WellsteadWatchCore

/** The application-context envelope: what the phone hands JS, and what the watch may let go. */
final class EnvelopeTests: XCTestCase {
  private func sha256(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }

  private func json(_ text: String) -> Data { Data(text.utf8) }

  func testTheHashIsSHA256InHex() {
    // As `shasum -a 256` gives it, so it's the same on every launch, unlike `hashValue`.
    XCTAssertEqual("015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862", sha256(json("{\"a\":1}")))
  }

  func testDeflateIsRawDeflateBothWays() throws {
    // `zlib.deflateRawSync('{"id":"w1","name":"Push"}')`, as the size budget in `watch.test.ts` measures.
    let fromNode = try XCTUnwrap(Data(base64Encoded: "q1bKTFGyUio3VNJRykvMTVWyUgooLc5QqgUA"))
    XCTAssertEqual("{\"id\":\"w1\",\"name\":\"Push\"}", String(decoding: try inflate(fromNode), as: UTF8.self))

    let text = json(String(repeating: "{\"weight_kg\":100,\"reps\":8}", count: 50))
    let packed = try deflate(text)
    XCTAssertLessThan(packed.count, text.count / 4)
    // No zlib header: raw DEFLATE.
    XCTAssertNotEqual(0x78, packed.first)
    XCTAssertEqual(text, try inflate(packed))
  }

  func testListedWorkoutsInflatesAndSkipsWhatWont() throws {
    let context: [String: Any] = [
      ContextKey.workouts: ["a": try deflate(json("{\"id\":\"a\"}")), "b": json("not deflated")],
      ContextKey.at: Int64(1),
    ]
    XCTAssertEqual(["a": json("{\"id\":\"a\"}")], listedWorkouts(context))
    XCTAssertEqual([:], listedWorkouts([:]))
  }

  func testUnreceivedLeavesOutWhatThePhoneTookInAsItIs() {
    let a = json("{\"id\":\"a\"}"), b = json("{\"id\":\"b\"}"), changed = json("{\"id\":\"b\",\"ended_at\":1}")
    let received = ["a": sha256(a), "b": sha256(b)]

    XCTAssertEqual([:], unreceived(["a": a, "b": b], received: received, hash: sha256))
    // The watch changed it after the phone took it in, so it's taken in again.
    XCTAssertEqual(["b": changed], unreceived(["a": a, "b": changed], received: received, hash: sha256))
    XCTAssertEqual(["c": a], unreceived(["c": a], received: received, hash: sha256))
  }

  func testStillListedDropsWhatTheWatchLetGo() {
    let received = ["a": "1", "b": "2"]
    XCTAssertEqual(["b": "2"], stillListed(received, by: ["b": json("{}"), "c": json("{}")]))
    XCTAssertEqual([:], stillListed(received, by: [:]))
  }

  func testTheWatchLetsGoWhatThePhoneTookInOrListsAsTakenIn() {
    let ended = json("{\"id\":\"a\",\"ended_at\":1}")
    XCTAssertTrue(isReleased("a", ended, received: ["a": sha256(ended)], takenIn: [], hash: sha256))
    XCTAssertTrue(isReleased("a", ended, received: [:], takenIn: ["a"], hash: sha256))
    // The phone took in an older copy: the newer one has to reach it first.
    XCTAssertFalse(isReleased("a", ended, received: ["a": sha256(json("{\"id\":\"a\"}"))], takenIn: [], hash: sha256))
    XCTAssertFalse(isReleased("a", ended, received: ["b": sha256(ended)], takenIn: ["b"], hash: sha256))
  }
}
