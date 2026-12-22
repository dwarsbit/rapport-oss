import ActivityKit
import Foundation

/// The same struct as the recorder plugin's (`recorder/ios/Sources/LiveActivity.swift`):
/// ActivityKit matches the two by name, so change both together.
struct RecordingAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var since: Date
    var paused: Bool
    var seconds: Double
    var marks: Int
    var status: String
  }

  var name: String
  /// Pause, resume, mark and stop, in the app's language.
  var labels: [String]
}
