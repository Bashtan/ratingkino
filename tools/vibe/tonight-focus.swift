import Foundation
import Vision
/* For tonight-focus.mjs: still paths on stdin, one per line → "path position found now then count".
   A phone's pane shows 45% of a still's width. Where should it look? At the faces; without any, at an
   animal, a person, or whatever draws the eye. position is for CSS object-position, in percent; now and
   then are how much of the faces the middle and that position show, 0 to 1. */
let V = 0.45, IMG = "https://image.tmdb.org/t/p/w780"
struct Item { let a: Double, b: Double, w: Double }
func kept(_ items: [Item], _ s: Double) -> Double {
  let total = items.reduce(0) { $0 + $1.w }
  return items.reduce(0) { r, i in
    let seen = max(0, min(i.b, s + V) - max(i.a, s)) / (i.b - i.a)
    return r + i.w * seen * seen * seen              // half a face is worth little
  } / max(total, 1e-9)
}
func best(_ items: [Item]) -> Double {
  var top = -1.0, at = (1 - V) / 2, n = 0
  let steps = 110
  for k in 0...steps {
    let s = (1 - V) * Double(k) / Double(steps), score = kept(items, s)
    if score > top + 1e-6 { top = score; at = s; n = 1 } else if abs(score - top) <= 1e-6 { n += 1; at += (s - at) / Double(n) }   // the middle of equally good places
  }
  return at
}
let paths = readLine(strippingNewline: true).map { first in [first] + sequence(state: ()) { _ in readLine(strippingNewline: true) } } ?? []
let group = DispatchGroup(), gate = DispatchSemaphore(value: 6), out = DispatchQueue(label: "out")
for path in paths {
  gate.wait(); group.enter()
  DispatchQueue.global().async {
    defer { gate.signal(); group.leave() }
    guard let url = URL(string: IMG + path), let data = try? Data(contentsOf: url) else { out.sync { print(path, "-", "missing") }; return }
    let faces = VNDetectFaceRectanglesRequest(), people = VNDetectHumanRectanglesRequest(), animals = VNRecognizeAnimalsRequest(), heat = VNGenerateAttentionBasedSaliencyImageRequest()
    people.upperBodyOnly = true
    let h = VNImageRequestHandler(data: data)
    try? h.perform([faces, people, animals, heat])
    func items(_ boxes: [CGRect], pad: Double) -> [Item] {
      let big = boxes.map { $0.width * $0.height }.max() ?? 0
      return boxes.filter { $0.width * $0.height >= big * 0.3 }.map { r in Item(a: max(0, r.minX - r.width * pad), b: min(1, r.maxX + r.width * pad), w: Double(r.width * r.height)) }
    }
    var what = "face", list = items((faces.results ?? []).filter { $0.confidence > 0.5 }.map { $0.boundingBox }, pad: 0.12)
    if list.isEmpty { what = "animal"; list = items((animals.results ?? []).map { $0.boundingBox }, pad: 0) }
    if list.isEmpty { what = "person"; list = items((people.results ?? []).filter { $0.confidence > 0.6 }.map { $0.boundingBox }, pad: 0) }
    if list.isEmpty, let o = heat.results?.first {
      what = "eye"; let b = o.pixelBuffer; CVPixelBufferLockBaseAddress(b, .readOnly); defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
      let w = CVPixelBufferGetWidth(b), hh = CVPixelBufferGetHeight(b), row = CVPixelBufferGetBytesPerRow(b) / 4, p = CVPixelBufferGetBaseAddress(b)!.assumingMemoryBound(to: Float32.self)
      for x in 0..<w { var s = 0.0; for y in 0..<hh { let q = Double(p[y * row + x]); s += q * q } ; list.append(Item(a: Double(x) / Double(w), b: Double(x + 1) / Double(w), w: s)) }
    }
    let s = list.isEmpty ? (1 - V) / 2 : best(list)
    out.sync { print(path, Int((s / (1 - V) * 100).rounded()), what, String(format: "%.2f %.2f %d", kept(list, (1 - V) / 2), kept(list, s), list.count)) }
  }
}
group.wait()
