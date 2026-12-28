import UIKit

/** Where a picture lies in its place, in points: how wide all of it is, and where it fades out, downwards. */
struct Laid {
  let width: CGFloat
  var left: CGFloat = 0
  var top: CGFloat = 0
  var fade: ClosedRange<CGFloat>?
}

extension Drawn {
  /** Of the two it comes in, the one for the dark or the light. */
  private func url(dark: Bool) -> URL? {
    name.isEmpty ? nil : Group.file("pictures/" + name.replacingOccurrences(of: "*", with: dark ? "dark" : "light"))
  }

  /**
   * What's seen of it in a place this large, no larger than that: iOS turns down a widget with a larger one, and a widget
   * has little memory to spare.
   */
  func cut(dark: Bool, _ laid: Laid, in size: CGSize, scale: CGFloat, on ground: UIColor? = nil) -> UIImage? {
    guard let url = url(dark: dark), let picture = UIImage(contentsOfFile: url.path) else { return nil }
    let format = UIGraphicsImageRendererFormat()
    format.scale = scale
    format.opaque = ground != nil
    // Standard colours, a quarter the memory of the wide ones an iPhone would take by itself.
    format.preferredRange = .standard
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      if let ground {
        ground.setFill()
        context.fill(CGRect(origin: .zero, size: size))
      }
      let height = laid.width * picture.size.height / picture.size.width
      picture.draw(in: CGRect(x: laid.left, y: laid.top - from * height, width: laid.width, height: height))
      guard let fade = laid.fade, let falls = CGGradient(
        colorSpace: CGColorSpaceCreateDeviceGray(), colorComponents: [0, 1, 0, 0], locations: [0, 1], count: 2)
      else { return }
      context.cgContext.setBlendMode(.destinationIn)
      context.cgContext.drawLinearGradient(
        falls, start: CGPoint(x: 0, y: fade.lowerBound), end: CGPoint(x: 0, y: fade.upperBound),
        options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    }
  }

  /** What's lit in it, close up, for beside a notification. */
  var closeUp: UIImage? {
    cut(dark: true, Laid(width: 600, left: -150, top: -200), in: CGSize(width: 300, height: 300), scale: 1, on: .black)
  }
}
