// Four-stroke waveguide engine. Adapted from engine_sound_generator_worklet.js,
// waveguide.js and engine_sound_generator.cpp, © 2021–2022 Antonio-R1 (MIT).
// This TypeScript subset builds both the JS and WebAssembly processors.
// Both paths keep the full guide network. Nothing allocates inside render().
const output = new Float32Array(4096 * 2)
export function address(): usize { return output.dataStart }

// Equal-length opposing delay lines can share one cursor as we only ever
// read their tails. Independent lengths are specified at 44.1 kHz.
const span: i32 = 1024
const forward = new Float32Array(40 * span)
const backward = new Float32Array(40 * span)
const size = new Int32Array(40)
const cursor = new Int32Array(40)
const left = new Float32Array(40)
const right = new Float32Array(40)

function wave(id: i32, a: f64, b: f64, reflectionA: f64, reflectionB: f64): void {
  const i = cursor[id], j = id * span + i
  const f: f64 = forward[j], r: f64 = backward[j]
  left[id] = f32(r * (1.0 - reflectionA))
  right[id] = f32(f * (1.0 - reflectionB))
  forward[j] = f32(a + r * reflectionA)
  backward[j] = f32(b + f * reflectionB)
  cursor[id] = i + 1 === size[id] ? 0 : i + 1
}

let model: i32 = -1, count: i32 = 0, rate: f64 = 44100
let rpm: f64 = 900, gas: f64 = 0, load: f64 = 0, phase: f64 = 0
let crank: f64 = 0, turbulence: f64 = 0, block: f64 = 0
let collector: f64 = 0, pressure: f64 = 0, duct: f64 = 0
let low: f64 = 0, high: f64 = 0, lowAir: f64 = 0
let bark: f64 = 0, bass: f64 = 0, rough: f64 = 0, runners: f64 = 0
let rumble: f64 = 0, idle: f64 = 0, split: f64 = 0
let targetLevel: f64 = 0, width: f64 = 0, intakeLevel: f64 = 0
let seed: i32 = 0x7d135e75
const bank = new Float32Array(8)
const firing = new Float32Array(8)

function lengthAt(samples: f64): i32 {
  const n = i32(samples * rate / 44100.0 + 0.5)
  return n > span ? span : n < 1 ? 1 : n
}
function tune(id: i32, sampleRate: f64): void {
  model = id
  rate = sampleRate
  // Engine-specific runner and resonator lengths, firing pulse width in
  // crank cycles, relative weighting of each bank and inlet noise.
  let inlet: f64 = 0, header: f64 = 0, branch: f64 = 0, pipe: f64 = 0
  let outlet: f64 = 0, muffler: f64 = 0, imbalance: f64 = 0
  switch (id) {
    case 0: // straight six, short equal-length primaries
      count=6; inlet=49; header=63; branch=38; pipe=152; outlet=33; muffler=20
      width=.026; intakeLevel=.86; targetLevel=.94; imbalance=.045; break
    case 1: // quiet cross-plane V8, long collector and two silencing stages
      count=8; inlet=80; header=71; branch=66; pipe=191; outlet=44; muffler=33
      width=.042; intakeLevel=.54; targetLevel=1.08; imbalance=.26; break
    case 2: // sports V8, separate banks, shorter pipes and louder combustion
      count=8; inlet=56; header=54; branch=46; pipe=118; outlet=26; muffler=13
      width=.019; intakeLevel=.75; targetLevel=.91; imbalance=.59; break
    case 3: // turbo inline four
      count=4; inlet=39; header=45; branch=31; pipe=122; outlet=20; muffler=14
      width=.024; intakeLevel=1.23; targetLevel=.49; imbalance=.053; break
    case 4: // flat six
      count=6; inlet=41; header=75; branch=34; pipe=93; outlet=19; muffler=10
      width=.021; intakeLevel=1.12; targetLevel=.89; imbalance=.19; break
    case 5: // long-stroke inline five
      count=5; inlet=87; header=79; branch=70; pipe=201; outlet=48; muffler=37
      width=.047; intakeLevel=.57; targetLevel=.94; imbalance=.14; break
    default: // V6 twin turbo, alternating banks
      count=6; inlet=58; header=47; branch=57; pipe=167; outlet=37; muffler=21
      width=.024; intakeLevel=1.08; targetLevel=.98; imbalance=.43; break
  }
  for (let i: i32 = 0; i < count; ++i) {
    // Cylinder ordering is acoustic only. No library samples are involved.
    const side: f64 = count === 8 ? ((0x69 >> i) & 1 ? 1.0 : -1.0) : (i & 1 ? 1.0 : -1.0)
    const lean = side * imbalance
    bank[i] = f32(1.0 + lean)
    firing[i] = f32(f64(i) / f64(count) + lean * (id===2 ? .026 : .008))
    const k = i << 2
    size[k] = lengthAt(10)
    size[k+1] = lengthAt(inlet * (1.0 + lean * .32))
    size[k+2] = lengthAt(header * (1.0 + lean * .47) + f64(i % 3))
    size[k+3] = lengthAt(branch * (1.0 - lean * .23))
  }
  size[32] = lengthAt(pipe)
  size[33] = lengthAt(muffler*.58)
  size[34] = lengthAt(muffler)
  size[35] = lengthAt(muffler*1.49)
  size[36] = lengthAt(muffler*2.08)
  size[37] = lengthAt(outlet)
  // Two asymmetric manifold paths. A cross-plane V8 has unequal pulse
  // intervals in each bank even with a perfectly regular crank.
  size[38] = lengthAt(header + (id === 2 ? 103.0 : 44.0))
  size[39] = lengthAt(header + (id === 2 ? 18.0 : 32.0))
  cursor.fill(0); left.fill(0); right.fill(0)
  forward.fill(0); backward.fill(0)
  crank=0; turbulence=0; block=0; collector=0; pressure=0; duct=0
  low=0; high=0; lowAir=0; phase=0; rpm=900; gas=0; load=0
  bark=0; bass=0; rough=0; runners=0; rumble=0; idle=0; split=0
}

// Continuous approximation of sin(pi*x), 0 <= x <= 1.
function pulse(x: f64): f64 {
  const y = 4.0*x*(1.0-x)
  return y*(.775+.225*y)
}
function noise(): f64 {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
  return f64(seed) * (1.0 / 2147483648.0)
}
function saturate(x: f64): f64 {
  return x / (1.0 + (x < 0 ? -x : x) * .78)
}

export function render(frames: i32, sampleRate: f64, id: i32, speed: f64,
                       accelerator: f64, effort: f64): void {
  if (id !== model || rate !== sampleRate) {
    tune(id, sampleRate)
    rpm=speed
  }
  const dt = 1.0/rate, norm = 4.0/f64(count)
  const intakeAlpha = 65000.0/(rate+65000.0), blockAlpha = 1020.0/(rate+1020.0)
  const airAlpha = 12600.0/(rate+12600.0), ventAlpha = 3700.0/(rate+3700.0)
  const amg = id === 2, gt = id === 6
  const bite: f64 = amg ? .128 : gt ? .086 : id === 1 ? .018 : id === 0 ? .076 : .033
  const bankLevel: f64 = amg ? .25 : id===1 ? .149 : gt ? .073 : .017
  const texture: f64 = amg ? 13500.0 : gt ? 9800.0 : id === 1 ? 3900.0 : 7800.0
  const raspAlpha = texture/(rate+texture)
  for (let j: i32 = 0; j < frames; ++j) {
    rpm += (speed-rpm)*dt*88.0
    gas += (accelerator-gas)*dt*61.0
    load += (effort-load)*dt*39.0
    turbulence += (noise()-turbulence)*intakeAlpha
    crank += (noise()-crank)*dt*366.0
    // Inlet rush, mechanical piston motion and four-stroke firing all use
    // crank phase; RPM jitter is smaller than the valve-opening interval.
    let inlet: f64 = 0, body: f64 = 0, outlet: f64 = 0, blast: f64 = 0
    let mainBank: f64 = 0, secondBank: f64 = 0
    for (let i: i32 = 0; i < count; ++i) {
      const k = i << 2
      let x = phase + firing[i] + crank*.009*f64(i+1)
      if (x >= 1.0) x -= 1.0
      if (x < 0.0) x += 1.0
      const openIn = x < .25 ? pulse(x*4.0) : 0.0
      const openOut = x > .75 ? pulse((x-.75)*4.0) : 0.0
      const inReflect = .929 - .88*openIn, outReflect = .941 - .90*openOut
      const stroke = x < .5 ? x*2.0 : x*2.0-1.0
      const cam = stroke < .75 ? stroke+.25 : stroke-.75
      const piston = cam < .5 ? pulse(cam*2.0) : -pulse(cam*2.0-1.0)
      const ignition = x > .5 && x < .5+width ? pulse((x-.5)/width) : 0.0
      const combustion = bank[i]*(piston*(.30+.09*gas)+ignition*(1.9+5.0*load))
      // Short blowdown front when the exhaust valve opens. It passes through
      // the header and muffler; part is heard directly through the manifold.
      const surge = x > .75 && x < .75+width ? pulse((x-.75)/width)*bank[i] : 0.0
      const burst = surge*(.33+load*1.39)*(1.0+.18*turbulence+crank)
      blast += burst
      if(bank[i] > 1.0) mainBank += burst
      else secondBank += burst
      const headerReturn: f64 = left[k+3], chamberLeft: f64 = left[k]
      wave(k+3, right[k+2], left[32]*norm*.25, .02, .014)
      wave(k+2, right[k]+burst, headerReturn, outReflect, .01)
      wave(k, combustion+right[k+1]*(1.0-inReflect), headerReturn*(1.0-outReflect), inReflect, outReflect)
      wave(k+1, turbulence*openIn*(.04+gas*.25), chamberLeft*(1.0-inReflect), .022, inReflect)
      inlet += left[k+1]
      body += left[k]
      outlet += right[k+3]
    }
    phase += dt*rpm/120.0
    if (phase >= 1.0) phase -= 1.0
    wave(32, outlet*norm, collector, .06, .12)
    wave(37, pressure, 0, .05, .18)
    wave(38, mainBank, 0, .57, .47)
    wave(39, secondBank, 0, .53, .42)
    collector=0; pressure=0
    for (let k: i32 = 33; k <= 36; ++k) {
      collector += left[k]
      pressure += right[k]
      wave(k, right[32]*.25, left[37]*.25, .0, .19)
    }
    block += (body*norm-block)*blockAlpha
    duct += (right[37]+blast*norm*(model===2?.37:.17)-duct)*ventAlpha
    lowAir += (inlet*norm-lowAir)*airAlpha
    // The thin-wall sport manifold transmits sharp firing edges and
    // pressure-driven rasp. The touring V8 retains more low frequencies.
    const port: f64 = right[38]+right[39]
    rough += (turbulence-rough)*raspAlpha
    bark += (port*(1.0+rough*(amg?.89:.61))-bark)*raspAlpha
    bass += (bark-bass)*dt*2410.0
    const bankDelta: f64 = right[38]-right[39]
    runners += (bankDelta-runners)*dt*(amg ? 2010.0 : 963.0)
    rumble += (runners-rumble)*dt*270.0
    split += (bankDelta-split)*dt*3410.0
    idle += (split-idle)*dt*410.0
    // Remove static pressure before saturation. Split the resonances between
    // channels subtly so a mono TV mix retains the complete engine.
    low += (duct-low)*dt*206.0
    high += (block-high)*dt*220.0
    const inletMix = lowAir*intakeLevel*(.086+.051*gas)
    const exhaustMix = (duct-low)*(.33+.13*load)
    const blockMix = (block-high)*.40
    const growl = saturate((bark-bass)*3.2)*bite + saturate((runners-rumble)*3.4)*bankLevel
    const offset = (split-idle)*bankLevel*.22
    output[j] = f32(saturate((inletMix*1.08+exhaustMix*.93+blockMix+growl+offset)*targetLevel))
    output[j+4096] = f32(saturate((inletMix*.92+exhaustMix*1.07+blockMix+growl-offset)*targetLevel))
  }
}
