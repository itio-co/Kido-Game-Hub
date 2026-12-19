// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "KidoUI",
    platforms: [
        .iOS(.v16),
        .macOS(.v13),
    ],
    products: [
        .library(
            name: "KidoUI",
            targets: ["KidoUI"]
        ),
    ],
    targets: [
        .target(
            name: "KidoUI",
            path: "Sources/KidoUI"
        ),
        .testTarget(
            name: "KidoUITests",
            dependencies: ["KidoUI"],
            path: "Tests/KidoUITests"
        ),
    ]
)
