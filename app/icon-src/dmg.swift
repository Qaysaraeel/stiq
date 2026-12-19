// DMG window background: drag hint and the one-time "Open Anyway" step.
// Usage: swift dmg.swift out.png scale   (660x420 points; Finder positions in tauri.conf.json match)
import AppKit

let a = CommandLine.arguments
let scale = CGFloat(Double(a[2])!)
let (w, h): (CGFloat, CGFloat) = (660, 420)
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(w * scale), pixelsHigh: Int(h * scale), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
rep.size = NSSize(width: w, height: h)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
// Finder measures from the top; AppKit from the bottom.
func y(_ top: CGFloat) -> CGFloat { h - top }

NSColor(srgbRed: 0.961, green: 0.961, blue: 0.969, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: w, height: h).fill()

// Arrow from the app slot (170, 190) to the Applications slot (490, 190).
let grey = NSColor(srgbRed: 0.43, green: 0.43, blue: 0.45, alpha: 1)
grey.setStroke()
let line = NSBezierPath()
line.lineWidth = 2
line.lineCapStyle = .round
line.lineJoinStyle = .round
line.move(to: NSPoint(x: 262, y: y(190)))
line.line(to: NSPoint(x: 398, y: y(190)))
line.move(to: NSPoint(x: 386, y: y(180)))
line.line(to: NSPoint(x: 398, y: y(190)))
line.line(to: NSPoint(x: 386, y: y(200)))
line.stroke()

func text(_ s: String, top: CGFloat, size: CGFloat, weight: NSFont.Weight, color: NSColor) {
    let style = NSMutableParagraphStyle()
    style.alignment = .center
    let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color, .paragraphStyle: style]
    NSAttributedString(string: s, attributes: attrs).draw(in: NSRect(x: 40, y: y(top) - size * 1.4, width: w - 80, height: size * 1.6))
}
text("Seret Stiq ke Applications", top: 300, size: 15, weight: .semibold, color: NSColor(white: 0.11, alpha: 1))
text("Pertama kali dibuka: System Settings → Privacy & Security → Open Anyway.", top: 330, size: 12, weight: .regular, color: grey)
text("Langkah ini hanya sekali. Pembaruan berikutnya terpasang dari dalam Stiq.", top: 350, size: 12, weight: .regular, color: grey)

NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[1]))
