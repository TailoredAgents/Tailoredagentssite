import SwiftUI

enum VoicePhase: String {
    case paused = "Paused", idle = "Ready", listening = "Listening", thinking = "Thinking"
    case preparing = "Preparing voice", speaking = "Speaking"
}

struct VisionEmblem: View {
    var active = false

    var body: some View {
        #if DEBUG || TA_INTERNAL
        Canvas { context, size in
            let unit = min(size.width, size.height) / 100
            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.scaleBy(x: unit, y: unit)
            context.translateBy(x: -50, y: -50)
            Self.portrait(&context, lit: active)
        }.accessibilityHidden(true)
        #else
        Text("V").font(.system(size: 22, weight: .bold, design: .rounded))
            .foregroundStyle(active ? Ink.canvas : Ink.teal)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(active ? Ink.teal : Ink.pair(0x1b414b, 0xdaf5f2), in: Circle())
            .overlay(Circle().stroke(Ink.teal, lineWidth: 1.2))
            .accessibilityHidden(true)
        #endif
    }

    #if DEBUG || TA_INTERNAL
    private static func portrait(_ g: inout GraphicsContext, lit: Bool) {
        func poly(_ points: [CGFloat]) -> Path {
            var p = Path()
            p.move(to: CGPoint(x: points[0], y: points[1]))
            for i in stride(from: 2, to: points.count, by: 2) {
                p.addLine(to: CGPoint(x: points[i], y: points[i+1]))
            }
            p.closeSubpath()
            return p
        }
        func ink(_ hex: Int) -> Color {
            Color(red: Double(hex >> 16)/255, green: Double((hex >> 8) & 255)/255, blue: Double(hex & 255)/255)
        }
        func shade(_ a: Int, _ b: Int, _ top: Double = 0, _ bottom: Double = 100) -> GraphicsContext.Shading {
            .linearGradient(Gradient(colors: [ink(a),ink(b)]), startPoint: CGPoint(x: 48,y: top), endPoint: CGPoint(x: 48,y: bottom))
        }
        var mask = Path()
        mask.move(to: CGPoint(x: 50, y: 3))
        mask.addCurve(to: CGPoint(x: 85, y: 36), control1: CGPoint(x: 73, y: 3), control2: CGPoint(x: 84, y: 18))
        for p in [CGPoint(x: 84,y: 56), CGPoint(x: 77,y: 74), CGPoint(x: 60,y: 94), CGPoint(x: 50,y: 97), CGPoint(x: 40,y: 94), CGPoint(x: 23,y: 74), CGPoint(x: 16,y: 56), CGPoint(x: 15,y: 36)] { mask.addLine(to: p) }
        mask.addCurve(to: CGPoint(x: 50, y: 3), control1: CGPoint(x: 16, y: 18), control2: CGPoint(x: 27, y: 3))
        g.fill(mask, with: shade(0x53777e, 0x091d2d))
        g.stroke(mask, with: shade(lit ? 0xb3fff8 : 0x7dcbca, 0x207a88), lineWidth: lit ? 2.8 : 1.6)
        for mirror in [false,true] {
            var side = g
            if mirror { side.translateBy(x: 100, y: 0); side.scaleBy(x: -1, y: 1) }
            func facet(_ points: [CGFloat], _ paint: GraphicsContext.Shading) { side.fill(poly(points), with: paint) }
            facet([15,41,10,46,13,60,21,68,20,48], shade(0x327983,0x101e2e,40,68))
            facet([17,33,23,17,36,9,28,29,20,38,25,63,17,54], shade(0x6cdbcf,0x123a4a,10,52))
            facet([22,35,34,11,50,5,50,94,40,91,28,73,24,57], shade(mirror ? 0xc42b54 : 0xff5573,mirror ? 0x711230 : 0x952340,7,88))
            facet([27,29,36,10,50,5,50,40,42,32], shade(0x54203c,0xc8264b,6,39))
            facet([24,29,43,35,49,44,43,50,26,42], shade(0xff7d86,0xa90e40,29,46))
            facet([22,40,43,45,47,51,34,54,25,50], .color(ink(0x101c36)))
            facet([26,44,42,48,39,51,31,50], .color(ink(0x4cbcff)))
            facet([29,45,41,48,38,50,32,49], .color(ink(0xe6ffff)))
            facet([24,49,32,55,41,54,34,64,29,67], shade(0xfa4669,0x8f133b,50,67))
            facet([19,49,30,67,39,74,41,89,26,73,20,60], shade(0x338692,0x0c2435,48,85))
            facet([30,67,42,55,46,62,39,70,39,75], .color(ink(mirror ? 0xad1b41 : 0xe14561)))
            if !mirror {
                facet([23,58,31,69,37,75,37,78,28,70], .color(ink(0x79c3cc)))
                facet([24,37,34,16,31,29], .color(ink(0xf89aa3)))
            }
        }
        g.fill(poly([50,43,45,62,50,65,55,62]), with: shade(0xb32247,0xff7887,43,65))
        g.fill(poly([43,63,50,65,57,63,50,68]), with: .color(ink(0x711027)))
        g.fill(poly([38,74,46,72,50,73,54,72,62,74,50,76]), with: .color(ink(0x390d29)))
        g.fill(poly([42,76,58,76,54,79,46,79]), with: .color(ink(0xfd7180)))
        g.fill(poly([41,84,50,81,59,84,56,91,50,93,44,91]), with: shade(0xc93e5d,0x8b203f,81,92))
        // Diffuse edge shadow and asymmetric specular light across the cheek and brow.
        var metal = g
        metal.clip(to: mask)
        metal.fill(mask, with: .radialGradient(Gradient(colors: [.clear, .black.opacity(0.08), .black.opacity(0.52)]),
            center: CGPoint(x: 39,y: 35), startRadius: 13, endRadius: 54))
        metal.blendMode = .screen
        for (x,y,r) in [(36.0,19.0,20.0),(33,56,10),(49,57,6),(47,84,8)] {
            metal.fill(mask, with: .radialGradient(Gradient(colors: [ink(0xffb595).opacity(0.58),.clear]),
                center: CGPoint(x: x,y: y), startRadius: 0, endRadius: r))
        }
        g.fill(poly([48,45,50,45,50,61,46,62]), with: shade(0x93314d,0xffb5a2,45,62))
        g.fill(poly([50,45,53,52,56,62,50,64]), with: shade(0xac2949,0x660f29,48,64))
        let gem = poly([50,11,59,21,50,35,41,21])
        g.stroke(gem, with: .color(ink(0x472032)), lineWidth: 3)
        g.fill(gem, with: shade(0xfffcd0,0xff9b13,11,32))
        g.fill(poly([50,12,50,32,43,21]), with: .color(ink(0xffcf39)))
        g.fill(poly([50,15,54,21,50,28,46,21]), with: .color(ink(0xfffce3)))
        if lit {
            g.fill(Path(ellipseIn: CGRect(x: 34,y: 5,width: 32,height: 32)),
                   with: .radialGradient(Gradient(colors: [.yellow.opacity(0.65),.clear]), center: CGPoint(x: 50,y: 21), startRadius: 1, endRadius: 16))
        }
    }
    #endif
}

struct VoiceRing: View {
    let meter: VoiceLevel
    let phase: VoicePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let still = reduceMotion || phase == .paused || phase == .idle
        TimelineView(.animation(minimumInterval: 1 / 30, paused: still)) { timeline in
            let now = timeline.date.timeIntervalSinceReferenceDate
            let intensity = still ? 0 : meter.read()
            Canvas { context, size in
                draw(&context, size: size, time: still ? 0 : now.truncatingRemainder(dividingBy: 200 * .pi), level: intensity)
            }
        }.opacity(phase == .paused ? 0.45 : 1)
    }

    private func draw(_ g: inout GraphicsContext, size: CGSize, time: Double, level: Double) {
        let r = min(size.width, size.height) / 2
        let turn = 2 * Double.pi
        let t = time * (phase == .thinking ? 2 : 1)
        let glint = Color(red: 0.57, green: 1, blue: 1)
        let blue = Color(red: 0.10, green: 0.36, blue: 1)
        let accent = phase == .speaking ? Color(red: 0.64, green: 0.39, blue: 1) : .cyan
        let color = Gradient(colors: [glint, accent, blue, accent, glint])
        g.translateBy(x: r, y: r)
        func point(_ angle: Double, _ radius: Double) -> CGPoint {
            CGPoint(x: r * radius * cos(angle), y: r * radius * sin(angle))
        }
        func disc(_ radius: Double) -> Path {
            Path(ellipseIn: CGRect(x: -r * radius, y: -r * radius, width: 2*r*radius, height: 2*r*radius))
        }
        g.fill(disc(1), with: .radialGradient(Gradient(colors: [blue.opacity(0.26), blue.opacity(0.05), accent.opacity(0.16 + level * 0.15), .clear]), center: .zero, startRadius: 0, endRadius: r))
        g.blendMode = .plusLighter
        let paint = GraphicsContext.Shading.conicGradient(color, center: .zero, angle: .radians(-t * 0.3))
        for i in 0..<3 {
            let radius = [0.38, 0.79, 0.94][i]
            g.stroke(disc(radius), with: .color(.cyan.opacity(0.22)), lineWidth: 0.6)
            for j in 0..<4 {
                let start = Double(j)*turn/4 + (i == 1 ? -0.4 : 0.2) * t
                var arc = Path()
                arc.addArc(center: .zero, radius: r*radius, startAngle: .radians(start), endAngle: .radians(start + (j.isMultiple(of: 2) ? 0.72 : 0.19)), clockwise: false)
                g.stroke(arc, with: paint, lineWidth: i == 1 ? 1.6 : 0.9)
            }
        }
        var ticks = Path()
        for i in 0..<144 {
            let a = Double(i) * turn/144
            let height = (i.isMultiple(of: 12) ? 0.055 : 0.014) + level * 0.055 * pow(sin(7*a + 2*t), 2)
            ticks.move(to: point(a, 0.9))
            ticks.addLine(to: point(a, 0.9-height))
        }
        g.stroke(ticks, with: .color(glint.opacity(0.6)), lineWidth: 0.9)

        // Layer continuous polar curves. Their crests drift through one another as
        // microphone energy or a spoken syllable expands the band.
        for i in 0..<28 {
            let u = Double(i)/27
            var wave = Path()
            for j in 0..<181 {
                let a = Double(j)*turn/180
                let crest = sin(3*a + t*1.4 + u*3) + 0.55*cos(5*a - t + u*5)
                let ripple = sin(9*a + 2*t + u*1.8) + 0.42*cos(13*a - 3*t)
                let radius = 0.55 + u*0.1 + crest*(0.06 + level*0.044) + ripple*(0.016 + level*0.02)
                let p = point(a, radius)
                if j == 0 { wave.move(to: p) } else { wave.addLine(to: p) }
            }
            var layer = g
            layer.opacity = i.isMultiple(of: 9) ? 0.9 : 0.32
            layer.stroke(wave, with: paint, lineWidth: i.isMultiple(of: 9) ? 1.3 : 0.6)
        }
        for i in -6...6 {
            let x = Double(i)
            let peak = cos(x * 0.23)
            let signal = abs(sin(1.8*x + t*3)) * (0.008 + level*0.16)
            let h = r * (0.018 + peak * (signal + 0.055))
            let bar = CGRect(x: x*r*0.038-r*0.009, y: -h, width: r*0.018, height: h*2)
            g.fill(Path(roundedRect: bar, cornerRadius: 3), with: .color(glint))
        }
    }
}
