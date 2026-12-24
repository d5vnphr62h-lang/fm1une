// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "FM1UNEBridgeCore",
    platforms: [.iOS(.v15), .macOS(.v13)],
    products: [
        .library(name: "FM1UNEBridgeCore", targets: ["FM1UNEBridgeCore"])
    ],
    targets: [
        .target(name: "FM1UNEBridgeCore", path: "Shared"),
        .testTarget(
            name: "FM1UNEBridgeCoreTests",
            dependencies: ["FM1UNEBridgeCore"],
            path: "Tests"
        )
    ]
)
