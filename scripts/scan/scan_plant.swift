// Free, on-device 3D scan of a plant from ordinary photos (Apple Object Capture).
// Needs an Apple Silicon Mac. No account, no credits, nothing uploaded.
//
// Build once:   swiftc -O scripts/scan/scan_plant.swift -o scripts/scan/scan_plant
// Run:          scripts/scan/scan_plant <photos-folder> <output.usdz> [reduced|medium|full]
//
// Then in Blender: File > Import > Universal Scene Description (.usdz), and run
// scripts/blender/prepare_plant.py to export the web .glb into public/models/.
//
// Taking the photos (phone camera is fine):
//   - 40–80 photos, walking a full circle around the plant at 2–3 heights
//   - each photo overlaps the previous one by ~70%
//   - soft even light (shade outdoors or a bright room), no harsh shadows
//   - plain, uncluttered background; plant on a table so the pot is visible
//   - keep the plant still (no wind), keep it in focus, don't zoom
import Foundation
import RealityKit

let args = CommandLine.arguments
guard args.count >= 3 else {
    print("usage: scan_plant <photos-folder> <output.usdz> [reduced|medium|full]")
    exit(1)
}
guard PhotogrammetrySession.isSupported else {
    print("Object Capture isn't supported on this Mac (needs Apple Silicon).")
    exit(1)
}

let input = URL(fileURLWithPath: args[1], isDirectory: true)
let output = URL(fileURLWithPath: args[2])
let detail: PhotogrammetrySession.Request.Detail
switch args.count > 3 ? args[3] : "medium" {
case "reduced": detail = .reduced
case "full": detail = .full
default: detail = .medium // good balance for the website
}

var config = PhotogrammetrySession.Configuration()
config.sampleOrdering = .sequential   // photos taken walking around in order
config.featureSensitivity = .high     // leaves have little texture; look harder for matches
config.isObjectMaskingEnabled = true  // cut the plant out of the background

let session = try PhotogrammetrySession(input: input, configuration: config)
try session.process(requests: [.modelFile(url: output, detail: detail)])

var lastPct = -1
for try await event in session.outputs {
    switch event {
    case .requestProgress(_, let fraction):
        let pct = Int(fraction * 100)
        if pct != lastPct { print("progress \(pct)%"); lastPct = pct }
    case .requestComplete(_, let result):
        if case .modelFile(let url) = result { print("saved \(url.path)") }
    case .requestError(_, let error):
        print("error: \(error)")
        exit(1)
    case .invalidSample(let id, let reason):
        print("skipped photo \(id): \(reason)")
    case .skippedSample(let id):
        print("skipped photo \(id)")
    case .processingComplete:
        print("done")
        exit(0)
    default:
        break
    }
}
