import SwiftUI

enum VoicePhase: String {
    case idle = "Ready", listening = "Listening", thinking = "Thinking"
    case preparing = "Preparing voice", speaking = "Speaking"
}

struct VisionEmblem: View {
    var active = false
    var hero = false

    var body: some View {
        #if DEBUG || TA_INTERNAL
        Canvas { context, size in
            let unit = min(size.width, size.height) / 100
            context.translateBy(x: size.width / 2, y: size.height / 2)
            context.scaleBy(x: unit, y: unit)
            context.translateBy(x: -50, y: -50)
            Self.portrait(&context, lit: active, detailed: hero)
        }.accessibilityHidden(true)
        #else
        Text("V").font(.system(size: hero ? 28 : 22, weight: .bold, design: .rounded))
            .foregroundStyle(active ? Ink.canvas : Ink.teal)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(active ? Ink.teal : Ink.pair(0x1b414b, 0xdaf5f2), in: Circle())
            .overlay(Circle().stroke(Ink.teal, lineWidth: 1.2))
            .accessibilityHidden(true)
        #endif
    }

    #if DEBUG || TA_INTERNAL
    private static func portrait(_ g: inout GraphicsContext, lit: Bool, detailed: Bool) {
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
            if detailed {
                facet([23,58,31,69,37,75,37,78,28,70], .color(ink(0x79c3cc)))
                facet([24,37,34,16,31,29], .color(ink(0xf89aa3)))
            }
        }
        g.fill(poly([50,43,45,62,50,65,55,62]), with: shade(0xb32247,0xff7887,43,65))
        g.fill(poly([43,63,50,65,57,63,50,68]), with: .color(ink(0x711027)))
        g.fill(poly([38,74,46,72,50,73,54,72,62,74,50,76]), with: .color(ink(0x390d29)))
        g.fill(poly([42,76,58,76,54,79,46,79]), with: .color(ink(0xfd7180)))
        g.fill(poly([41,84,50,81,59,84,56,91,50,93,44,91]), with: shade(0xc93e5d,0x8b203f,81,92))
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

struct VisionHalo: View {
    var phase: VoicePhase = .idle
    var meter: VoiceLevel?
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.scenePhase) private var scene
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let still = reduced || scene != .active || phase == .idle
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: still)) { clock in
            let level = still ? 0 : meter?.read() ?? 0
            let t = still ? 0 : clock.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 200 * .pi)
            ZStack {
                Canvas { g, size in
                    Self.rings(&g, size: size, phase: phase, time: t, energy: level, dark: scheme == .dark)
                }
                VisionEmblem(active: phase == .speaking || phase == .listening, hero: true)
                    .padding(0).scaleEffect(0.48)
            }
        }.aspectRatio(1, contentMode: .fit).accessibilityHidden(true)
    }

    private static func rings(_ g: inout GraphicsContext, size: CGSize, phase: VoicePhase, time: Double, energy: Double, dark: Bool) {
        let r = Double(min(size.width, size.height)) * 0.5
        let t = time * (phase == .thinking ? 2 : 1)
        let hue: Color = phase == .speaking ? .purple : .cyan
        let light: Color = dark ? Color(red: 0.58, green: 1, blue: 1) : .teal
        let colors = Gradient(colors: [light,hue,.blue,hue,light])
        g.translateBy(x: r, y: r)
        let paint = GraphicsContext.Shading.conicGradient(colors, center: .zero, angle: .radians(-0.3 * t))
        g.fill(Path(ellipseIn: CGRect(x: -r,y: -r,width: 2*r,height: 2*r)), with: .radialGradient(Gradient(colors: [hue.opacity(0.18),.blue.opacity(0.07),hue.opacity(0.1+0.15*energy),.clear]), center: .zero, startRadius: 0, endRadius: r))
        if dark { g.blendMode = .plusLighter }
        let circle = 2 * Double.pi
        for (index, radius) in [0.52,0.81,0.966].enumerated() {
            var marks = Path()
            for j in 0..<4 {
                let a = Double(j) * .pi/2 + t * (index == 1 ? -0.4 : 0.2)
                var arc = Path()
                arc.addArc(center: .zero, radius: r * radius, startAngle: .radians(a), endAngle: .radians(a + (j % 2 == 0 ? 0.72 : 0.19)), clockwise: false)
                marks.addPath(arc)
            }
            g.stroke(marks, with: paint, lineWidth: index == 1 ? 1.5 : 0.8)
        }
        var tick = Path()
        for n in 0..<144 {
            let angle = Double(n)*circle/144
            let x: Double = cos(angle) * r
            let y: Double = sin(angle) * r
            let length = (n % 12 == 0 ? 0.06 : 0.02) + energy*0.06*pow(sin(7*angle+2*t),2)
            tick.move(to: CGPoint(x: x*0.91, y: y*0.91))
            tick.addLine(to: CGPoint(x: x*(0.91-length), y: y*(0.91-length)))
        }
        g.stroke(tick, with: .color(light.opacity(0.66)), lineWidth: 0.75)
        for n in 0..<20 {
            let offset = Double(n)/19
            var trace = Path()
            for i in 0...144 {
                let a = Double(i)*circle/144
                let primary = sin(3*a + 1.4*t + 3*offset) + 0.52*cos(5*a - t + 5*offset)
                let fine = sin(9*a + 2*t + 1.8*offset) + 0.4*cos(13*a - 3*t)
                let distance: Double = r*(0.594 + 0.106*offset + (0.045 + energy*0.03)*primary + (0.014+energy*0.02)*fine)
                let point = CGPoint(x: distance*cos(a), y: distance*sin(a))
                if i == 0 { trace.move(to: point) } else { trace.addLine(to: point) }
            }
            g.opacity = n % 6 == 0 ? 0.94 : 0.31
            g.stroke(trace, with: paint, lineWidth: n % 6 == 0 ? 1.1 : 0.65)
        }
    }
}
